import { For, lazy } from 'solid-js';

import { openModal } from '~/com/globals/modals';

import { preferences } from '~/desktop/globals/settings';

import { MAX_POST_TAGS, getAddableTags } from '~/desktop/lib/settings/tag-groups';

import { IconButton } from '~/com/primitives/icon-button';
import { MenuItem, MenuItemIcon, MenuRoot } from '~/com/primitives/menu';

import { Flyout, offsetlessMiddlewares } from '~/com/components/Flyout';

import PlaylistAddIcon from '~/com/icons/baseline-playlist-add';
import SettingsOutlinedIcon from '~/com/icons/outline-settings';

import { VIEW_CONTENT, VIEW_TAG_GROUPS } from '../../settings/settings-views/_router';

const SettingsDialog = lazy(() => import('../../settings/SettingsDialog'));

export interface TagGroupsActionProps {
	/** Hidden tags of the post, expected to be a mutable store */
	tags: string[];
}

const TagGroupsAction = (props: TagGroupsActionProps) => {
	return (
		<Flyout
			button={
				<button
					title="Add a hashtag group"
					class={/* @once */ IconButton({ color: 'muted', class: '-my-1' })}
				>
					<PlaylistAddIcon />
				</button>
			}
			placement="bottom-end"
			middleware={offsetlessMiddlewares}
		>
			{({ close, menuProps }) => (
				<div {...menuProps} class={/* @once */ MenuRoot()}>
					<div class="px-3 py-2 text-sm">
						<p class="font-bold">Add a hashtag group</p>
					</div>

					<For
						each={preferences.composer.tagGroups}
						fallback={<p class="px-3 py-2 text-de text-muted-fg">No hashtag groups added.</p>}
					>
						{(group) => {
							const addable = () => getAddableTags(props.tags, group.tags, MAX_POST_TAGS);

							return (
								<button
									disabled={addable().length === 0}
									onClick={() => {
										const added = addable();

										close();
										props.tags.push(...added);
									}}
									class={/* @once */ MenuItem()}
								>
									<div class="min-w-0 grow">
										<p class="overflow-hidden text-ellipsis whitespace-nowrap">{group.name}</p>
										<p class="line-clamp-2 break-words text-muted-fg">
											{group.tags.map((tag) => `#${tag}`).join(' ')}
										</p>
									</div>
								</button>
							);
						}}
					</For>

					<button
						onClick={() => {
							close();
							openModal(() => (
								<SettingsDialog initialViews={[{ type: VIEW_CONTENT }, { type: VIEW_TAG_GROUPS }]} />
							));
						}}
						class={/* @once */ MenuItem()}
					>
						<SettingsOutlinedIcon class={/* @once */ MenuItemIcon()} />
						<span>Manage hashtag groups</span>
					</button>
				</div>
			)}
		</Flyout>
	);
};

export default TagGroupsAction;
