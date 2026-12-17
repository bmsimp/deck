import { type JSX, createSignal, lazy } from 'solid-js';

import { createInfiniteQuery } from '@mary/solid-query';

import { searchProfiles, searchProfilesKey } from '~/api/queries/search-profiles';

import { getModerationOptions } from '~/com/globals/shared';

import { IconButton } from '~/com/primitives/icon-button';

import { LINK_PROFILE, useLinking } from '~/com/components/Link';
import { ProfileFollowAccessory } from '~/com/components/items/ProfileItem';
import ProfileList from '~/com/components/lists/ProfileList';

import SettingsOutlinedIcon from '~/com/icons/outline-settings';

import type { UserSearchPaneConfig } from '../../../globals/panes';
import Pane from '../Pane';
import PaneAside from '../PaneAside';
import PaneBody from '../PaneBody';
import { usePaneContext } from '../PaneContext';

const GenericPaneSettings = lazy(() => import('../settings/GenericPaneSettings'));
const UserSearchPaneSettings = lazy(() => import('../settings/UserSearchPaneSettings'));

const UserSearchPane = () => {
	const [isSettingsOpen, setIsSettingsOpen] = createSignal(false);

	const linking = useLinking();
	const { pane } = usePaneContext<UserSearchPaneConfig>();

	const profiles = createInfiniteQuery(() => ({
		queryKey: searchProfilesKey(pane.uid, pane.query),
		queryFn: searchProfiles,
		initialPageParam: undefined,
		getNextPageParam: (last) => last.cursor,
		meta: {
			moderation: getModerationOptions(pane.uid),
		},
	}));

	return [
		<Pane
			title={pane.query}
			subtitle="User search"
			actions={
				<>
					<button
						title="Column settings"
						onClick={() => setIsSettingsOpen(!isSettingsOpen())}
						class={/* @once */ IconButton({ edge: 'right', color: 'muted' })}
					>
						<SettingsOutlinedIcon />
					</button>
				</>
			}
		>
			<PaneBody>
				<ProfileList
					query={profiles}
					asideAccessory={ProfileFollowAccessory}
					onItemClick={(profile, alt) => {
						if (alt) {
							return;
						}

						linking.navigate({ type: LINK_PROFILE, actor: profile.did });
					}}
				/>
			</PaneBody>
		</Pane>,

		() => {
			if (isSettingsOpen()) {
				return (
					<PaneAside onClose={() => setIsSettingsOpen(false)}>
						<UserSearchPaneSettings />
						<GenericPaneSettings />
					</PaneAside>
				);
			}
		},
	] as unknown as JSX.Element;
};

export default UserSearchPane;
