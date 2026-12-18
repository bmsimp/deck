import { For, Show, createEffect, createMemo } from 'solid-js';

import type { ComAtprotoRepoApplyWrites } from '@atcute/atproto';
import { ok } from '@atcute/client';
import type { $type, Did } from '@atcute/lexicons';
import { createInfiniteQuery, createMutation, createQuery } from '@mary/solid-query';

import { multiagent } from '~/api/globals/agent';
import { type OrphanStatus, checkOrphanProfiles, queueOrphanIdentity } from '~/api/orphan-members';
import { getListMembers, getListMembersKey } from '~/api/queries/get-list-members';
import {
	type ListMembership,
	getListMemberships,
	getListMembershipsKey,
	listMembershipsOptions,
} from '~/api/queries/get-list-memberships';
import type { SignalizedList } from '~/api/stores/lists';
import { getRecordId } from '~/api/utils/misc';

import { chunked } from '~/utils/misc';

import { closeModal, useModalState } from '../../../globals/modals';
import { Button } from '../../../primitives/button';
import { DialogActions, DialogBody, DialogHeader, DialogRoot, DialogTitle } from '../../../primitives/dialog';
import DialogOverlay from '../DialogOverlay';

export interface PruneListOrphanDialogProps {
	/** Expected to be static */
	list: SignalizedList;
}

const PruneListOrphanDialog = (props: PruneListOrphanDialogProps) => {
	const list = props.list;
	const uri = list.uri;
	const uid = list.uid;

	const { disableBackdropClose, close } = useModalState();

	const memberships = createQuery(() => {
		return {
			queryKey: getListMembershipsKey(uid),
			queryFn: getListMemberships,
			...listMembershipsOptions,
		};
	});

	const members = createInfiniteQuery(() => {
		return {
			queryKey: getListMembersKey(list.uid, list.uri),
			queryFn: getListMembers,
			staleTime: 0,
			refetchOnMount: 'always',
			initialPageParam: undefined,
			getNextPageParam: (last) => last.cursor,
		};
	});

	// Still crawling: `getList` pages are fetched one after another below
	const isListLoading = () => members.isFetching || (members.hasNextPage && !members.isError) || memberships.isFetching;

	// listitem records in the owner's repo that the AppView's `getList` didn't return
	const candidates = createMemo(() => {
		const $memberships = memberships.data;
		const $members = members.data;

		if ($memberships && $members) {
			const actualUris = new Set($members.pages.flatMap((page) => page.members.map((member) => member.uri)));

			return $memberships.filter((x) => x.listUri === uri && !actualUris.has(x.itemUri));
		}
	});

	// `getList` also leaves out listitems it hasn't indexed yet, which belong to
	// live accounts: those still have a profile, and aren't orphans.
	const profileCheck = createQuery(() => {
		const $candidates = candidates();

		return {
			queryKey: ['checkOrphanProfiles', uid, $candidates?.map((x) => x.itemUri) ?? []] as const,
			queryFn: () => checkOrphanProfiles(uid, $candidates!),
			enabled: $candidates !== undefined && !isListLoading() && !members.isError && !memberships.isError,
			// checked once per opening of the dialog
			staleTime: Infinity,
			gcTime: 0,
		};
	});

	const orphans = () => profileCheck.data?.prune;

	const pruneMutation = createMutation((queryClient) => ({
		mutationFn: async () => {
			const $orphanUris = orphans()!.map((x) => x.itemUri);

			const writes: $type.enforce<ComAtprotoRepoApplyWrites.Delete>[] = $orphanUris.map((uri) => ({
				$type: 'com.atproto.repo.applyWrites#delete',
				collection: 'app.bsky.graph.listitem',
				rkey: getRecordId(uri),
			}));

			const agent = await multiagent.connect(uid);

			const chunks = chunked(writes, 10);
			const promises = chunks.map((chunk) => {
				return ok(
					agent.rpc.post('com.atproto.repo.applyWrites', {
						input: {
							repo: uid,
							writes: chunk,
						},
					}),
				);
			});

			try {
				const results = await Promise.allSettled(promises);

				for (const result of results) {
					if (result.status === 'rejected') {
						throw new Error(result.reason);
					}
				}
			} catch (err) {
				// We don't know which ones are still valid, so we have to invalidate
				// these queries to prevent stales.
				queryClient.invalidateQueries({
					queryKey: getListMembershipsKey(uid),
					exact: true,
				});

				queryClient.invalidateQueries({
					queryKey: ['getListMembers', uid, uri],
				});

				throw err;
			}

			return { uris: $orphanUris };
		},
		onSuccess: ({ uris }: { uris: string[] }) => {
			close();

			const set = new Set(uris);

			// 1. Update memberships data
			queryClient.setQueryData<ListMembership[]>(getListMembershipsKey(uid), (prev) => {
				if (prev) {
					return prev.filter((x) => !set.has(x.itemUri));
				}

				return prev;
			});
		},
	}));

	const isLoading = () => isListLoading() || profileCheck.isFetching;

	const orphanCount = () => {
		const $orphans = orphans();
		return $orphans && !isLoading() ? $orphans.length : 'N/A';
	};

	createEffect(() => {
		if (!members.isFetchingNextPage && members.hasNextPage) {
			members.fetchNextPage();
		}
	});

	createEffect(() => {
		disableBackdropClose.value = pruneMutation.isPending;
	});

	return (
		<DialogOverlay>
			<div class={/* @once */ DialogRoot({ size: 'sm' })}>
				<div class={/* @once */ DialogHeader()}>
					<h1 class={/* @once */ DialogTitle()}>Prune orphan list members?</h1>
				</div>

				<div class={/* @once */ DialogBody({ padded: true, scrollable: true, class: 'flex flex-col gap-4 pb-2' })}>
					<p class="text-sm">
						This will prune <b>{orphanCount()}</b> orphan members from <b>{list.name.value}</b>.
					</p>

					{(() => {
						if (isLoading()) {
							return <p class="text-sm text-muted-fg">Retrieving list members</p>;
						}

						if (members.isError || memberships.isError) {
							return <p class="text-sm text-negative">Something went wrong, try again later.</p>;
						}

						if (orphanCount() === 0) {
							return <p class="text-sm text-muted-fg">No pruning necessary.</p>;
						}
					})()}

					<Show when={!isLoading() && profileCheck.data}>
						{(check) => (
							<>
								<Show when={!check().profilesChecked}>
									<p class="text-sm text-muted-fg">
										Couldn't check whether these accounts are still active on Bluesky.
									</p>
								</Show>

								<Show when={check().prune.length > 0}>
									<ul class="flex flex-col gap-2">
										<For each={check().prune}>{(orphan) => <OrphanRow did={orphan.actor} />}</For>
									</ul>
								</Show>

								<Show when={check().active.length > 0}>
									<div class="flex flex-col gap-1">
										<p class="text-sm font-bold">Still active, not pruned</p>
										<ul class="flex flex-col gap-1">
											<For each={check().active}>
												{({ profile }) => (
													<li class="min-w-0 truncate text-sm text-muted-fg">
														<Show when={profile.displayName?.trim()}>
															{(name) => <span class="font-bold text-primary">{name()} </span>}
														</Show>
														@{profile.handle}
													</li>
												)}
											</For>
										</ul>
									</div>
								</Show>
							</>
						)}
					</Show>
				</div>

				<fieldset disabled={disableBackdropClose.value} class={/* @once */ DialogActions()}>
					<button onClick={closeModal} class={/* @once */ Button({ variant: 'ghost' })}>
						Cancel
					</button>
					<button
						disabled={(() => {
							const $orphans = orphans();
							return isLoading() || !$orphans || $orphans.length < 1;
						})()}
						onClick={() => {
							pruneMutation.mutate();
						}}
						class={/* @once */ Button({ variant: 'primary' })}
					>
						Prune
					</button>
				</fieldset>
			</div>
		</DialogOverlay>
	);
};

const STATUS_LABELS: Record<OrphanStatus, string> = {
	'not-on-bluesky': 'Not on Bluesky (deactivated, suspended or deleted)',
	deleted: 'Deleted',
	unknown: 'Unknown',
};

const OrphanRow = (props: { did: Did }) => {
	const did = props.did;

	const identity = createQuery(() => ({
		queryKey: ['resolveOrphanIdentity', did] as const,
		queryFn: () => queueOrphanIdentity(did),
		staleTime: Infinity,
	}));

	return (
		<li class="flex min-w-0 flex-col">
			<span class="truncate text-sm font-bold">
				{(() => {
					const handle = identity.data?.handle;
					return handle ? `@${handle}` : did;
				})()}
			</span>
			<span class="truncate text-de text-muted-fg">
				{identity.data ? STATUS_LABELS[identity.data.status] : 'Looking up…'}
			</span>
		</li>
	);
};

export default PruneListOrphanDialog;
