import { For } from 'solid-js';

import { preferences } from '~/desktop/globals/settings';

import { IconButton } from '~/com/primitives/icon-button';
import { ListBox, ListBoxItemChevron, ListBoxItemInteractive } from '~/com/primitives/list-box';

import AddIcon from '~/com/icons/baseline-add';
import ArrowLeftIcon from '~/com/icons/baseline-arrow-left';
import ChevronRightIcon from '~/com/icons/baseline-chevron-right';

import { VIEW_TAG_GROUP_FORM, useViewRouter } from '../_router';

const TagGroupsView = () => {
	const router = useViewRouter();

	return (
		<div class="contents">
			<div class="flex h-13 shrink-0 items-center gap-2 border-b border-divider px-4">
				<button
					title="Return to previous screen"
					onClick={router.back}
					class={/* @once */ IconButton({ edge: 'left' })}
				>
					<ArrowLeftIcon />
				</button>

				<h2 class="grow text-base font-bold">Hashtag groups</h2>

				<button
					title="Add new hashtag group"
					onClick={() => router.to({ type: VIEW_TAG_GROUP_FORM, name: undefined })}
					class={/* @once */ IconButton({ edge: 'right' })}
				>
					<AddIcon />
				</button>
			</div>
			<div class="flex grow flex-col gap-6 overflow-y-auto p-4">
				{preferences.composer.tagGroups.length === 0 ? (
					<div class="text-center text-sm text-muted-fg">No hashtag groups added.</div>
				) : (
					<div class={ListBox}>
						<For each={preferences.composer.tagGroups}>
							{(group) => (
								<button
									onClick={() => router.to({ type: VIEW_TAG_GROUP_FORM, name: group.name })}
									class={ListBoxItemInteractive}
								>
									<div class="min-w-0 grow">
										<p class="break-words font-bold">{group.name}</p>
										<p class="break-words text-de text-muted-fg">
											{group.tags.map((tag) => `#${tag}`).join(' ')}
										</p>
									</div>

									<ChevronRightIcon class={ListBoxItemChevron} />
								</button>
							)}
						</For>
					</div>
				)}
			</div>
		</div>
	);
};

export default TagGroupsView;
