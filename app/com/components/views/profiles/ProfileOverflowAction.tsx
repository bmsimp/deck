import BanIcon from 'lucide-solid/icons/ban';
import ExternalLinkIcon from 'lucide-solid/icons/external-link';
import EyeIcon from 'lucide-solid/icons/eye';
import EyeOffIcon from 'lucide-solid/icons/eye-off';
import HashIcon from 'lucide-solid/icons/hash';
import ListIcon from 'lucide-solid/icons/list';
import ListPlusIcon from 'lucide-solid/icons/list-plus';
import Repeat2Icon from 'lucide-solid/icons/repeat-2';
import RepeatOffIcon from 'lucide-solid/icons/repeat-off';
import TriangleExclamationPointIcon from 'lucide-solid/icons/triangle-exclamation-point';
import UsersIcon from 'lucide-solid/icons/users';
import Volume2Icon from 'lucide-solid/icons/volume-2';
import VolumeXIcon from 'lucide-solid/icons/volume-x';
import { type JSX, createMemo, lazy } from 'solid-js';

import { multiagent } from '~/api/globals/agent';
import { isProfileTempMuted } from '~/api/moderation';
import { getProfileMute } from '~/api/mutations/mute-profile';
import type { SignalizedProfile } from '~/api/stores/profiles';

import { openModal } from '../../../globals/modals';
import { getModerationOptions } from '../../../globals/shared';
import { MenuItem, MenuItemIcon, MenuRoot } from '../../../primitives/menu';
import { Flyout } from '../../Flyout';
import { LINK_PROFILE_FEEDS, LINK_PROFILE_LISTS, LINK_PROFILE_STARTER_PACKS, useLinking } from '../../Link';

const AddProfileInListDialog = lazy(() => import('../../dialogs/lists/AddProfileInListDialog'));
const BlockConfirmDialog = lazy(() => import('../../dialogs/BlockConfirmDialog'));
const MuteConfirmDialog = lazy(() => import('../../dialogs/MuteConfirmDialog'));
const ReportDialog = lazy(() => import('../../dialogs/ReportDialog'));
const SilenceConfirmDialog = lazy(() => import('../../dialogs/SilenceConfirmDialog'));

export interface ProfileOverflowActionProps {
	profile: SignalizedProfile;
	children: JSX.Element;
}

const ProfileOverflowAction = (props: ProfileOverflowActionProps) => {
	const linking = useLinking();

	return (() => {
		const profile = props.profile;
		const did = profile.did;

		const associated = profile.associated;

		const isSelf = profile.uid === did;
		const isOwnAccount = createMemo(() => multiagent.accounts.some((account) => account.did === did));

		const isTempMuted = () => isProfileTempMuted(getModerationOptions(profile.uid), did);
		const isMuted = () => profile.viewer.muted.value;
		const isMuteScoped = () => !isMuted() && getProfileMute(profile) !== 'none';
		const isBlocked = () => profile.viewer.blocking.value;

		const isRepostHidden = createMemo(() => {
			const moderation = getModerationOptions(profile.uid);
			const index = moderation.hideReposts.indexOf(did);

			if (index !== -1) {
				return { index: index };
			}
		});

		return (
			<Flyout button={props.children} placement="bottom-end">
				{({ close, menuProps }) => (
					<div {...menuProps} class={/* @once */ MenuRoot()}>
						<a
							href={`https://bsky.app/profile/${did}`}
							target="_blank"
							onClick={close}
							class={/* @once */ MenuItem()}
						>
							<ExternalLinkIcon class={/* @once */ MenuItemIcon()} />
							<span>Open in Bluesky app</span>
						</a>

						{associated.value?.lists && (
							<button
								onClick={() => {
									close();
									linking.navigate({ type: LINK_PROFILE_LISTS, actor: did });
								}}
								class={/* @once */ MenuItem()}
							>
								<ListIcon class={/* @once */ MenuItemIcon()} />
								<span>View lists</span>
							</button>
						)}

						{associated.value?.feedgens && (
							<button
								onClick={() => {
									close();
									linking.navigate({ type: LINK_PROFILE_FEEDS, actor: did });
								}}
								class={/* @once */ MenuItem()}
							>
								<HashIcon class={/* @once */ MenuItemIcon()} />
								<span>View feeds</span>
							</button>
						)}

						{associated.value.starterPacks > 0 && (
							<button
								onClick={() => {
									close();
									linking.navigate({ type: LINK_PROFILE_STARTER_PACKS, actor: did });
								}}
								class={/* @once */ MenuItem()}
							>
								<UsersIcon class={/* @once */ MenuItemIcon()} />
								<span>View starter packs</span>
							</button>
						)}

						<hr class="mx-2 my-1 border-divider" />

						<button
							onClick={() => {
								close();
								openModal(() => <AddProfileInListDialog profile={profile} />);
							}}
							class={/* @once */ MenuItem()}
						>
							<ListPlusIcon class={/* @once */ MenuItemIcon()} />
							<span class="overflow-hidden text-ellipsis whitespace-nowrap">{`Add/remove from lists`}</span>
						</button>

						{!isSelf && (
							<button
								onClick={() => {
									const moderation = getModerationOptions(profile.uid);
									const array = moderation.hideReposts;
									const repostHidden = isRepostHidden();

									close();

									if (repostHidden) {
										array.splice(repostHidden.index, 1);
									} else {
										array.push(did);
									}
								}}
								class={/* @once */ MenuItem()}
							>
								{(() => {
									const Icon = !isRepostHidden() ? RepeatOffIcon : Repeat2Icon;
									return <Icon class={/* @once */ MenuItemIcon()} />;
								})()}
								<span>
									{isRepostHidden() ? `Show reposts in all accounts` : `Hide reposts in all accounts`}
								</span>
							</button>
						)}

						{(() => {
							if (!isOwnAccount()) {
								return (
									<button
										onClick={() => {
											close();
											openModal(() => <SilenceConfirmDialog profile={profile} />);
										}}
										class={/* @once */ MenuItem()}
									>
										{(() => {
											const Icon = !isMuted() ? EyeOffIcon : EyeIcon;
											return <Icon class={/* @once */ MenuItemIcon()} />;
										})()}
										<span>{!isTempMuted() ? `Silence user` : `Unsilence user`}</span>
									</button>
								);
							}
						})()}

						{!isSelf && (
							<button
								onClick={() => {
									close();
									openModal(() => (
										<MuteConfirmDialog uid={/* @once */ profile.uid} did={/* @once */ profile.did} />
									));
								}}
								class={/* @once */ MenuItem()}
							>
								{(() => {
									const Icon = !isMuted() ? VolumeXIcon : Volume2Icon;
									return <Icon class={/* @once */ MenuItemIcon()} />;
								})()}
								<span class="overflow-hidden text-ellipsis whitespace-nowrap">
									{isMuted() ? `Unmute user` : isMuteScoped() ? `Change mute` : `Mute user`}
								</span>
							</button>
						)}

						{!isSelf && (
							<button
								onClick={() => {
									close();
									openModal(() => (
										<BlockConfirmDialog uid={/* @once */ profile.uid} did={/* @once */ profile.did} />
									));
								}}
								class={/* @once */ MenuItem()}
							>
								<BanIcon class={/* @once */ MenuItemIcon()} />
								<span class="overflow-hidden text-ellipsis whitespace-nowrap">
									{isBlocked() ? `Unblock user` : `Block user`}
								</span>
							</button>
						)}

						{!isSelf && (
							<button
								onClick={() => {
									close();

									openModal(() => (
										<ReportDialog
											uid={/* @once */ profile.uid}
											report={/* @once */ { type: 'profile', did: did }}
										/>
									));
								}}
								class={/* @once */ MenuItem()}
							>
								<TriangleExclamationPointIcon class={/* @once */ MenuItemIcon()} />
								<span class="overflow-hidden text-ellipsis whitespace-nowrap">{`Report user`}</span>
							</button>
						)}
					</div>
				)}
			</Flyout>
		);
	}) as unknown as JSX.Element;
};

export default ProfileOverflowAction;
