import InfoIcon from 'lucide-solid/icons/info';
import SettingsIcon from 'lucide-solid/icons/settings';
import { type JSX, createSignal, lazy } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import { createQuery } from '@mary/solid-query';

import { getInitialListInfo, getListInfo, getListInfoKey } from '~/api/queries/get-list-info';

import { IconButton } from '~/com/primitives/icon-button';

import { VirtualContainer } from '~/com/components/VirtualContainer';

import { type CustomListPaneConfig, getColumnViewParams } from '../../../globals/panes';
import Pane from '../Pane';
import PaneAside from '../PaneAside';
import PaneBody from '../PaneBody';
import { usePaneContext } from '../PaneContext';
import ColumnTimeline from '../partials/ColumnTimeline';
import ListHeader from '../partials/ListHeader';

const ColumnViewSettings = lazy(() => import('../settings/ColumnViewSettings'));
const CustomListPaneSettings = lazy(() => import('../settings/CustomListPaneSettings'));
const GenericPaneSettings = lazy(() => import('../settings/GenericPaneSettings'));

const CustomListPane = () => {
	const [isSettingsOpen, setIsSettingsOpen] = createSignal(false);

	const { pane } = usePaneContext<CustomListPaneConfig>();

	return [
		<Pane
			title={pane.list.name}
			subtitle="User list"
			actions={
				<>
					<button
						title={`${pane.infoVisible ? `Hide` : `Show`} list information`}
						onClick={() => (pane.infoVisible = !pane.infoVisible)}
						class={/* @once */ IconButton({ color: 'muted' })}
					>
						<InfoIcon />
					</button>

					<button
						title="Column settings"
						onClick={() => setIsSettingsOpen(!isSettingsOpen())}
						class={/* @once */ IconButton({ edge: 'right', color: 'muted' })}
					>
						<SettingsIcon />
					</button>
				</>
			}
		>
			<PaneBody>
				{(() => {
					if (pane.infoVisible) {
						return <ListHeaderAccessory uid={pane.uid} uri={pane.list.uri} />;
					}
				})()}

				<ColumnTimeline
					uid={pane.uid}
					params={{
						type: 'list',
						uri: pane.list.uri,
						showReplies: pane.showReplies,
						showQuotes: pane.showQuotes,
						...getColumnViewParams(pane),
					}}
				/>
			</PaneBody>
		</Pane>,

		(() => {
			if (isSettingsOpen()) {
				return (
					<PaneAside onClose={() => setIsSettingsOpen(false)}>
						<CustomListPaneSettings />
						<ColumnViewSettings postTypes />
						<GenericPaneSettings />
					</PaneAside>
				);
			}
		}) as unknown as JSX.Element,
	];
};

export default CustomListPane;

const ListHeaderAccessory = (props: { uid: Did; uri: string }) => {
	const list = createQuery(() => {
		const key = getListInfoKey(props.uid, props.uri);

		return {
			queryKey: key,
			queryFn: getListInfo,
			initialDataUpdatedAt: 0,
			initialData: () => getInitialListInfo(key),
		};
	});

	return (
		<VirtualContainer class="shrink-0">
			<ListHeader list={list.data} />
			<hr class="border-divider" />
		</VirtualContainer>
	);
};
