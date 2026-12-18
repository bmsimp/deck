import { For } from 'solid-js';

import { POST_TYPES, type PostType, isPostTypeIgnored } from '~/api/post-types';

import type { PaneConfig, PostTypePaneConfig } from '~/desktop/globals/panes';

import { modelChecked } from '~/utils/input';

import Checkbox from '~/com/components/inputs/Checkbox';

import { usePaneContext } from '../PaneContext';

const POST_TYPE_LABELS: Record<PostType, string> = {
	photo: 'Photos',
	video: 'Videos',
	link: 'Links',
	quote: 'Quotes',
};

export interface ColumnViewSettingsProps {
	/** Offer the post type filter, for Home, Feed and List columns */
	postTypes?: boolean;
}

/** The post type filter and the grid view, which are kept in the column */
const ColumnViewSettings = (props: ColumnViewSettingsProps) => {
	const { pane } = usePaneContext<PaneConfig & PostTypePaneConfig & { showQuotes?: boolean }>();

	// Saved values of boxes that are disabled are kept, and ignored while they are
	const isDisabled = (type: PostType) => {
		return isPostTypeIgnored(type, { grid: !!pane.grid, showQuotes: pane.showQuotes !== false });
	};

	const setPostType = (type: PostType, checked: boolean) => {
		const prev = pane.postTypes ?? [];
		const next = POST_TYPES.filter((t) => (t === type ? checked : prev.includes(t)));

		if (next.length > 0) {
			pane.postTypes = next;
		} else {
			delete pane.postTypes;
		}
	};

	return (
		<div class="flex flex-col border-b border-divider pb-5">
			{props.postTypes && (
				<>
					<p class="p-4 text-sm font-bold">Only show posts with</p>

					<div class="mx-4 flex flex-col gap-2 text-sm">
						<For each={POST_TYPES}>
							{(type) => (
								<fieldset disabled={isDisabled(type)} class="disabled:opacity-50">
									<label class="flex items-center justify-between gap-2">
										<span>{POST_TYPE_LABELS[type]}</span>
										<Checkbox
											ref={modelChecked(
												() => !!pane.postTypes?.includes(type),
												(next) => setPostType(type, next),
											)}
										/>
									</label>
								</fieldset>
							)}
						</For>
					</div>
				</>
			)}

			<p class="p-4 text-sm font-bold">Display</p>

			<div class="mx-4 flex flex-col gap-2 text-sm">
				<label class="flex items-center justify-between gap-2">
					<span>Show as grid</span>
					<Checkbox
						ref={modelChecked(
							() => !!pane.grid,
							(next) => {
								if (next) {
									pane.grid = true;
								} else {
									delete pane.grid;
								}
							},
						)}
					/>
				</label>
			</div>
		</div>
	);
};

export default ColumnViewSettings;
