import { createEffect, createSignal, untrack } from 'solid-js';

import type { AppBskyGraphDefs } from '@atcute/bluesky';
import { type InfiniteData, createQuery, useQueryClient } from '@mary/solid-query';

import { getAccountHandle, multiagent } from '~/api/globals/agent.ts';
import {
	type ProfileMute,
	getProfileMute,
	isMutingQuoteposts,
	isMutingReposts,
	toProfileMute,
	updateProfileMute,
} from '~/api/mutations/mute-profile.ts';
import { getInitialProfile, getProfile, getProfileKey } from '~/api/queries/get-profile.ts';
import type { TimelinePage, getTimelineKey } from '~/api/queries/get-timeline.ts';
import type { SignalizedProfile } from '~/api/stores/profiles.ts';
import { produceTimelineFilter, removeScopedMutedPosts } from '~/api/updaters/timeline-filter.ts';
import { formatQueryError } from '~/api/utils/misc.ts';

import { getUniqueId } from '~/utils/misc';

import SwitchAccountAction from '~/desktop/components/flyouts/SwitchAccountAction.tsx';

import { closeModal } from '../../globals/modals.tsx';
import { Button } from '../../primitives/button.ts';
import { DialogActions, DialogBody, DialogHeader, DialogRoot, DialogTitle } from '../../primitives/dialog.ts';
import { ListBox, ListBoxItemReadonly } from '../../primitives/list-box.ts';
import CircularProgress from '../CircularProgress.tsx';
import { EmbedListContent } from '../embeds/EmbedList.tsx';
import Checkbox from '../inputs/Checkbox.tsx';
import Radio from '../inputs/Radio.tsx';

import DialogOverlay from './DialogOverlay.tsx';
import type { MuteConfirmDialogProps } from './MuteConfirmDialog.tsx';

type ListViewBasic = AppBskyGraphDefs.ListViewBasic;

const MuteConfirmDialog = (props: MuteConfirmDialogProps) => {
	const did = props.did;

	const [uid, setUid] = createSignal(props.uid);

	const query = createQuery(() => {
		const key = getProfileKey(uid(), did);

		return {
			queryKey: key,
			queryFn: getProfile,
			initialData: () => getInitialProfile(key),
			initialDataUpdatedAt: 0,
		};
	});

	createEffect(() => {
		const $uid = uid();
		if ($uid && !multiagent.accounts.some((account) => account.did === $uid)) {
			const next = multiagent.active;

			if (next) {
				setUid(next);
			} else {
				closeModal();
			}
		}
	});

	return (
		<DialogOverlay>
			<div class={/* @once */ DialogRoot({ size: 'sm' })}>
				{(() => {
					const profile = query.data;
					if (profile) {
						const mutedByList = profile.viewer.mutedByList.value;
						if (mutedByList) {
							return renderMutedByListDialog(profile, mutedByList);
						}

						if (profile.viewer.muted.value) {
							return renderUnmuteDialog(profile);
						}

						return renderMuteConfirmDialog(profile);
					}

					if (query.isError) {
						return (
							<div class="contents">
								<div class={/* @once */ DialogHeader()}>
									<h1 class={/* @once */ DialogTitle()}>Something went wrong</h1>
								</div>

								<div class={/* @once */ DialogBody({ padded: true })}>
									<p class="text-sm">Please try again later.</p>
									<p class="text-sm text-muted-fg">{formatQueryError(query.error)}</p>
								</div>

								<div class={/* @once */ DialogActions()}>
									<button onClick={closeModal} class={/* @once */ Button({ variant: 'primary' })}>
										Dismiss
									</button>
								</div>
							</div>
						);
					}

					return (
						<div class="grid place-items-center" style="height:160px">
							<CircularProgress />
						</div>
					);
				})()}

				<div class="shrink-0 border-t border-divider p-4 text-sm">
					<div class="flex items-center justify-between gap-4">
						<span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-muted-fg">
							Taking action as <b class="text-primary">{'@' + getAccountHandle(uid())}</b>
						</span>

						<SwitchAccountAction value={uid()} exclude={[did]} onChange={setUid}>
							<button class="text-accent hover:underline">Change</button>
						</SwitchAccountAction>
					</div>
				</div>
			</div>
		</DialogOverlay>
	);
};

export default MuteConfirmDialog;

const renderMutedByListDialog = (profile: SignalizedProfile, list: ListViewBasic) => {
	return (
		<div class="contents">
			<div class={/* @once */ DialogHeader()}>
				<h1 class={/* @once */ DialogTitle()}>Cannot unmute this user</h1>
			</div>

			<div class={/* @once */ DialogBody({ padded: true, class: 'flex flex-col gap-3' })}>
				<p class="text-sm">
					We can't unmute <strong>@{profile.handle.value}</strong> because you've chosen to mute users that
					are on this list:
				</p>

				<EmbedListContent list={list} />
			</div>

			<div class={/* @once */ DialogActions()}>
				<button onClick={closeModal} class={/* @once */ Button({ variant: 'primary' })}>
					Dismiss
				</button>
			</div>
		</div>
	);
};

const renderUnmuteDialog = (profile: SignalizedProfile) => {
	return (
		<div class="contents">
			<div class={/* @once */ DialogHeader()}>
				<h1 class={/* @once */ DialogTitle()}>{`Unmute @${profile.handle.value}?`}</h1>
			</div>

			<div class={/* @once */ DialogBody({ padded: true, class: 'flex flex-col gap-4' })}>
				<p class="text-sm">Their posts will be allowed to show in your timeline.</p>
			</div>

			<div class={/* @once */ DialogActions()}>
				<button onClick={closeModal} class={/* @once */ Button({ variant: 'ghost' })}>
					Cancel
				</button>
				<button
					onClick={() => {
						closeModal();
						updateProfileMute(profile, 'none');
					}}
					class={/* @once */ Button({ variant: 'primary' })}
				>
					Unmute
				</button>
			</div>
		</div>
	);
};

const renderMuteConfirmDialog = (profile: SignalizedProfile) => {
	const queryClient = useQueryClient();
	const radioName = getUniqueId();

	// The choice starts from the mute as it was when the dialog opened, and is then the user's to change.
	const initial = untrack(() => getProfileMute(profile));
	const isScoped = initial !== 'none';

	const [everything, setEverything] = createSignal(!isScoped);
	const [reposts, setReposts] = createSignal(isMutingReposts(initial));
	const [quoteposts, setQuoteposts] = createSignal(isMutingQuoteposts(initial));

	const choice = (): ProfileMute => (everything() ? 'everything' : toProfileMute(reposts(), quoteposts()));

	const handleConfirm = (next: ProfileMute) => {
		const uid = profile.uid;
		const did = profile.did;

		closeModal();
		updateProfileMute(profile, next);

		if (next === 'everything') {
			const updateTimeline = produceTimelineFilter(did);

			queryClient.setQueriesData<InfiniteData<TimelinePage>>(
				{
					predicate: (query) => {
						const [t, u, p] = query.queryKey as ReturnType<typeof getTimelineKey>;

						// Do not try to filter user's own feed
						return t === 'getTimeline' && u === uid && (p.type !== 'profile' || p.actor !== did);
					},
				},
				(data) => {
					if (!data) {
						return data;
					}

					return updateTimeline(data);
				},
			);
		} else if (next !== 'none') {
			removeScopedMutedPosts(queryClient, uid, did, next);
		}
	};

	const scope = (label: string, checked: () => boolean, setChecked: (next: boolean) => void) => (
		<label class={ListBoxItemReadonly}>
			<span class="grow font-medium">{label}</span>
			<Checkbox
				checked={checked()}
				onInput={(ev) => {
					setChecked(ev.target.checked);
					setEverything(false);
				}}
			/>
		</label>
	);

	return (
		<div class="contents">
			<div class={/* @once */ DialogHeader()}>
				<h1 class={/* @once */ DialogTitle()}>
					{isScoped ? `Change mute for @${profile.handle.value}` : `Mute @${profile.handle.value}?`}
				</h1>
			</div>

			<div class={/* @once */ DialogBody({ padded: true, class: 'flex flex-col gap-4' })}>
				<div class={ListBox}>
					<label class={ListBoxItemReadonly}>
						<span class="grow font-medium">Everything</span>
						<Radio name={radioName} checked={everything()} onInput={() => setEverything(true)} />
					</label>
					<label class={ListBoxItemReadonly}>
						<span class="grow font-medium">Only some posts</span>
						<Radio name={radioName} checked={!everything()} onInput={() => setEverything(false)} />
					</label>
				</div>

				<div class={ListBox}>
					{scope(`Reposts`, () => !everything() && reposts(), setReposts)}
					{scope(`Quote posts`, () => !everything() && quoteposts(), setQuoteposts)}
				</div>

				<p class="text-sm text-muted-fg">
					{everything()
						? `Their posts will no longer show up in your timeline, but they can still see your posts and follow you.`
						: `The posts you pick won't show in your home timeline, feeds or lists. Bluesky keeps this mute, so it also applies in other Bluesky apps.`}
				</p>
			</div>

			<div class={/* @once */ DialogActions()}>
				<button onClick={closeModal} class={/* @once */ Button({ variant: 'ghost' })}>
					Cancel
				</button>
				{isScoped && (
					<button onClick={() => handleConfirm('none')} class={/* @once */ Button({ variant: 'outline' })}>
						Unmute
					</button>
				)}
				<button
					disabled={choice() === 'none'}
					onClick={() => handleConfirm(choice())}
					class={/* @once */ Button({ variant: 'primary' })}
				>
					{isScoped ? `Save` : `Mute`}
				</button>
			</div>
		</div>
	);
};
