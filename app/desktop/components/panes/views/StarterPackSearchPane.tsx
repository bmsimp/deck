import { type JSX, createSignal, lazy } from 'solid-js';

import { createInfiniteQuery } from '@mary/solid-query';

import { searchStarterPacks, searchStarterPacksKey } from '~/api/queries/search-starter-packs';

import { IconButton } from '~/com/primitives/icon-button';

import List from '~/com/components/List';
import { VirtualContainer } from '~/com/components/VirtualContainer';
import StarterPackItem from '~/com/components/items/StarterPackItem';

import SettingsOutlinedIcon from '~/com/icons/outline-settings';

import type { StarterPackSearchPaneConfig } from '../../../globals/panes';
import Pane from '../Pane';
import PaneAside from '../PaneAside';
import PaneBody from '../PaneBody';
import { usePaneContext } from '../PaneContext';

const GenericPaneSettings = lazy(() => import('../settings/GenericPaneSettings'));
const StarterPackSearchPaneSettings = lazy(() => import('../settings/StarterPackSearchPaneSettings'));

const StarterPackSearchPane = () => {
	const [isSettingsOpen, setIsSettingsOpen] = createSignal(false);

	const { pane } = usePaneContext<StarterPackSearchPaneConfig>();

	const packs = createInfiniteQuery(() => ({
		queryKey: searchStarterPacksKey(pane.uid, pane.query),
		queryFn: searchStarterPacks,
		initialPageParam: undefined,
		getNextPageParam: (last) => last.cursor,
	}));

	return [
		<Pane
			title={pane.query}
			subtitle="Starter pack search"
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
				<List
					data={packs.data?.pages.flatMap((page) => page.starterPacks)}
					error={packs.error}
					render={(pack) => {
						return (
							<VirtualContainer class="shrink-0" estimateHeight={96}>
								<StarterPackItem pack={pack} />
							</VirtualContainer>
						);
					}}
					fallback={<p class="p-4 text-sm text-muted-fg">No starter packs match this search.</p>}
					hasNextPage={packs.hasNextPage}
					isFetchingNextPage={packs.isFetching}
					onEndReached={() => packs.fetchNextPage()}
					onRefresh={() => packs.refetch()}
				/>
			</PaneBody>
		</Pane>,

		() => {
			if (isSettingsOpen()) {
				return (
					<PaneAside onClose={() => setIsSettingsOpen(false)}>
						<StarterPackSearchPaneSettings />
						<GenericPaneSettings />
					</PaneAside>
				);
			}
		},
	] as unknown as JSX.Element;
};

export default StarterPackSearchPane;
