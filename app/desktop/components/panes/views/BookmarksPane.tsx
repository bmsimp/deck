import { type JSX, createSignal, lazy } from 'solid-js';

import { IconButton } from '~/com/primitives/icon-button';

import SettingsOutlinedIcon from '~/com/icons/outline-settings';

import { type BookmarksPaneConfig, getColumnViewParams } from '../../../globals/panes';
import Pane from '../Pane';
import PaneAside from '../PaneAside';
import PaneBody from '../PaneBody';
import { usePaneContext } from '../PaneContext';
import ColumnTimeline from '../partials/ColumnTimeline';

const ColumnViewSettings = lazy(() => import('../settings/ColumnViewSettings'));
const GenericPaneSettings = lazy(() => import('../settings/GenericPaneSettings'));

const BookmarksPane = () => {
	const [isSettingsOpen, setIsSettingsOpen] = createSignal(false);

	const { pane } = usePaneContext<BookmarksPaneConfig>();

	return [
		<Pane
			title="Bookmarks"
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
				<ColumnTimeline uid={pane.uid} params={{ type: 'bookmarks', ...getColumnViewParams(pane) }} />
			</PaneBody>
		</Pane>,
		() => {
			if (isSettingsOpen()) {
				return (
					<PaneAside onClose={() => setIsSettingsOpen(false)}>
						<ColumnViewSettings />
						<GenericPaneSettings />
					</PaneAside>
				);
			}
		},
	] as unknown as JSX.Element;
};

export default BookmarksPane;
