import { type JSX, createSignal, lazy } from 'solid-js';

import { createQuery } from '@mary/solid-query';

import { type Trend, getTrends, getTrendsKey } from '~/api/queries/get-trends';

import { formatCompact } from '~/utils/intl/number';

import { IconButton } from '~/com/primitives/icon-button';
import { Interactive } from '~/com/primitives/interactive';

import { LINK_FEED, Link } from '~/com/components/Link';
import List from '~/com/components/List';
import TimeAgo from '~/com/components/TimeAgo';

import SettingsOutlinedIcon from '~/com/icons/outline-settings';

import type { TrendsPaneConfig } from '../../../globals/panes';
import Pane from '../Pane';
import PaneAside from '../PaneAside';
import PaneBody from '../PaneBody';
import { usePaneContext } from '../PaneContext';

const GenericPaneSettings = lazy(() => import('../settings/GenericPaneSettings'));

const REFRESH_INTERVAL = 5 * 60_000;

const TrendsPane = () => {
	const [isSettingsOpen, setIsSettingsOpen] = createSignal(false);

	const { pane } = usePaneContext<TrendsPaneConfig>();

	const trends = createQuery(() => ({
		queryKey: getTrendsKey(pane.uid),
		queryFn: getTrends,
		// The interval is paused while the app is in the background, so this is
		// what catches up on coming back to it.
		staleTime: REFRESH_INTERVAL,
		refetchOnWindowFocus: true,
		refetchInterval: REFRESH_INTERVAL,
	}));

	return [
		<Pane
			title="Trending topics"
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
					data={trends.data}
					error={trends.error}
					render={(trend) => <TrendItem trend={trend} />}
					fallback={
						<div class="border-b border-divider p-4">
							<p class="text-center text-sm text-muted-fg">Nothing is trending right now.</p>
						</div>
					}
					isFetchingNextPage={trends.isLoading}
					// Says that "Try again" is doing something if there are older trends on screen
					isRefreshing={trends.isRefetching && trends.isError}
					onEndReached={() => trends.refetch()}
				/>
			</PaneBody>
		</Pane>,
		() => {
			if (isSettingsOpen()) {
				return (
					<PaneAside onClose={() => setIsSettingsOpen(false)}>
						<GenericPaneSettings />
					</PaneAside>
				);
			}
		},
	] as unknown as JSX.Element;
};

export default TrendsPane;

const trendItem = Interactive({
	variant: 'muted',
	class: 'flex cursor-pointer flex-col gap-1 border-b border-divider px-4 py-3 text-sm',
});

const formatCategory = (category: string) => {
	const text = category.replace(/-/g, ' ');
	return text[0].toUpperCase() + text.slice(1);
};

const TrendItem = ({ trend }: { trend: Trend }) => {
	const { name, description, feed, startedAt, postCount, hot, category } = trend;

	const details = [
		postCount !== undefined && `${formatCompact(postCount)} ${postCount === 1 ? `post` : `posts`}`,
		category && formatCategory(category),
	].filter(Boolean);

	return (
		<Link to={{ type: LINK_FEED, actor: feed.actor, rkey: feed.rkey }} class={trendItem}>
			<div class="flex items-baseline gap-2">
				<p class="min-w-0 grow break-words font-bold">{name}</p>
				{hot && <span class="shrink-0 text-xs font-bold text-accent">Hot</span>}
			</div>

			{description && <p class="break-words">{description}</p>}

			<p class="text-xs text-muted-fg empty:hidden">
				{details.join(' • ')}
				{startedAt !== undefined && (
					<TimeAgo value={startedAt}>
						{(relative, absolute) => (
							<span title={absolute()}>{(details.length > 0 ? ' • ' : '') + relative()}</span>
						)}
					</TimeAgo>
				)}
			</p>
		</Link>
	);
};
