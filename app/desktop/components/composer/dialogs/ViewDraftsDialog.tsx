import { Show, createEffect, createMemo, createResource } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import { createInfiniteQuery, createMutation } from '@mary/solid-query';

import { getDrafts, getDraftsKey } from '~/api/queries/get-drafts';
import { listDrafts } from '~/api/stores/drafts';

import { closeModal, openModal, useModalState } from '~/com/globals/modals';

import { Button } from '~/com/primitives/button';
import { DialogBody, DialogHeader, DialogRoot, DialogTitle } from '~/com/primitives/dialog';
import { IconButton } from '~/com/primitives/icon-button';

import CircularProgress from '~/com/components/CircularProgress';
import List from '~/com/components/List';
import DialogOverlay from '~/com/components/dialogs/DialogOverlay';

import CloseIcon from '~/com/icons/baseline-close';

import { useComposer } from '../ComposerContext';
import { useDraftContext } from '../utils/draft-context';
import {
	type ConflictChoice,
	DraftError,
	cleanUpDraftStorage,
	formatDraftError,
	getDeviceDrafts,
	getSavePlan,
	mergeDrafts,
	saveSyncedDraft,
	updateDeviceDraft,
} from '../utils/save-draft';
import { isStateFilled } from '../utils/state';

import DraftConflictDialog from './drafts/DraftConflictDialog';
import DraftItem from './drafts/DraftItem';
import SaveDraftDialog from './drafts/SaveDraftDialog';

const ViewDraftsDialog = () => {
	const composer = useComposer();
	const context = useDraftContext();
	const { disableBackdropClose } = useModalState();

	const uid = createMemo(() => composer.state()?.author);

	const synced = createInfiniteQuery(() => {
		const $uid = uid();

		return {
			enabled: $uid !== undefined,
			queryKey: getDraftsKey($uid!),
			queryFn: getDrafts,
			initialPageParam: undefined as string | undefined,
			getNextPageParam: (last) => last.cursor,
			// Other apps can change these, so load them again whenever this is opened
			staleTime: 0,
			// Device drafts are held back until this either loads or fails, so don't wait while offline
			networkMode: 'always',
		};
	});

	const [device, { refetch: refetchDevice }] = createResource(
		() => [uid()] as const,
		([uid]) => getDeviceDrafts(uid),
	);

	const syncedDrafts = createMemo(() => {
		const $uid = uid();
		const data = synced.data;

		return $uid && data ? listDrafts($uid, data.pages) : undefined;
	});

	const drafts = createMemo(() => {
		const $device = !device.error ? device.latest : [];
		if (!$device) {
			return;
		}

		// Device drafts have to be reachable if Bluesky isn't
		const hasMore = !synced.error && (synced.hasNextPage || (uid() !== undefined && !synced.data));

		return mergeDrafts(syncedDrafts() ?? [], $device, hasMore);
	});

	const save = createMutation(() => ({
		// Fail while offline, instead of waiting for the connection to come back
		networkMode: 'always',
		mutationFn: async (onConflict: 'ask' | ConflictChoice) => {
			const state = composer.state()!;
			const plan = getSavePlan(state);

			if (plan.type === 'device') {
				await updateDeviceDraft(plan.existing!.id, state);
				return { type: 'saved' } as const;
			}

			const result = await saveSyncedDraft(state, context, onConflict);

			if (result.type === 'saved' && !result.remembered) {
				// Don't clear the only place that still has them
				state.draft = result.draft;
				throw new DraftError(
					`Bluesky has the draft now, but this browser couldn't keep its hidden tags and languages.`,
				);
			}

			return result;
		},
		onSuccess: ({ type }) => {
			if (type === 'conflict') {
				openModal(() => <DraftConflictDialog onChoose={(choice) => save.mutate(choice)} />);
				return;
			}

			composer._reset();
			refetchDevice();
		},
		onError: (err) => console.error(`Failed to save draft`, err),
	}));

	const plan = createMemo(() => {
		const state = composer.state();
		return state && getSavePlan(state);
	});

	const openSaveDialog = () => {
		openModal(() => (
			<SaveDraftDialog
				onSave={() => {
					save.reset();
					refetchDevice();
				}}
			/>
		));
	};

	// What's in the composer can't change while it's being saved
	createEffect(() => {
		disableBackdropClose.value = save.isPending;
	});

	let cleaned: Did | undefined;
	createEffect(() => {
		const $uid = uid();
		const $drafts = syncedDrafts();

		if ($uid && $drafts && cleaned !== $uid && !synced.hasNextPage && !synced.isFetching && !synced.error) {
			cleaned = $uid;
			cleanUpDraftStorage($uid, $drafts).catch((err) => console.error(`Failed to clean up drafts`, err));
		}
	});

	return (
		<DialogOverlay>
			<fieldset
				disabled={save.isPending}
				class={/* @once */ DialogRoot({ size: 'sm', fullHeight: true, class: 'min-w-0' })}
			>
				<div class={/* @once */ DialogHeader({ divider: true })}>
					<button
						title="Close dialog"
						type="button"
						onClick={closeModal}
						class={/* @once */ IconButton({ edge: 'left' })}
					>
						<CloseIcon />
					</button>

					<h1 class={/* @once */ DialogTitle()}>Drafts</h1>

					<Show when={save.isPending}>
						<CircularProgress />
					</Show>

					<button
						disabled={(() => {
							const state = composer.state();
							return !state || !isStateFilled(state) || composer.isAddingMedia();
						})()}
						onClick={() => {
							const $plan = plan()!;

							if ($plan.type === 'device' && !$plan.existing) {
								openSaveDialog();
							} else {
								save.mutate('ask');
							}
						}}
						class={/* @once */ Button({ variant: 'outline', size: 'xs' })}
					>
						{plan()?.existing ? `Update draft` : `Save as draft`}
					</button>
				</div>

				<Show when={save.error}>
					{(err) => (
						<div role="alert" class="shrink-0 border-b border-divider px-4 py-3 text-sm">
							<p class="font-bold">There was a problem saving the draft</p>
							<p class="break-words text-muted-fg">{formatDraftError(err())}</p>

							<Show when={plan()?.type === 'synced'}>
								<button
									onClick={openSaveDialog}
									class={/* @once */ Button({ variant: 'outline', size: 'xs', class: 'mt-3' })}
								>
									Save on this device
								</button>
							</Show>
						</div>
					)}
				</Show>

				<Show when={device.error}>
					{(err) => (
						<p role="alert" class="shrink-0 border-b border-divider px-4 py-3 text-sm text-muted-fg">
							Couldn't load the drafts on this device. {formatDraftError(err())}
						</p>
					)}
				</Show>

				<div class={/* @once */ DialogBody({ class: 'flex flex-col', scrollable: true, padded: false })}>
					<List
						data={drafts()}
						error={synced.error}
						render={(draft) => <DraftItem draft={draft} uid={uid()} onChange={refetchDevice} />}
						hasNextPage={synced.hasNextPage}
						isFetchingNextPage={synced.isFetching || device.loading}
						onEndReached={() => synced.fetchNextPage()}
						onRefresh={() => synced.refetch()}
					/>
				</div>
			</fieldset>
		</DialogOverlay>
	);
};

export default ViewDraftsDialog;
