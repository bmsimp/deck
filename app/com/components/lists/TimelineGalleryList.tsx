import { For, Match, Switch } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import { createInfiniteQuery, useQueryClient } from '@mary/solid-query';

import { type TimelineParams, getTimeline, getTimelineKey } from '~/api/queries/get-timeline';
import { getQueryErrorInfo, keepItemsQueryOptions } from '~/api/utils/query';

import { getTimelineQueryMeta } from '../../globals/shared';
import { loadMoreBtn } from '../../primitives/interactive';
import CircularProgress from '../CircularProgress';
import LimitedPageLoader from '../LimitedPageLoader';
import GalleryItem from '../items/GalleryItem';
import GenericErrorView from '../views/GenericErrorView';

import { createTimelineAutoLoad } from './auto-load';

export interface TimelineGalleryListProps {
	uid: Did;
	params: TimelineParams;
	/** Load more while scrolling, a few pages at a time, instead of with a button */
	loadOnScroll?: boolean;
}

const TimelineGalleryList = (props: TimelineGalleryListProps) => {
	const queryClient = useQueryClient();

	const timeline = createInfiniteQuery(() => ({
		queryKey: getTimelineKey(props.uid, props.params),
		queryFn: getTimeline,
		...keepItemsQueryOptions,
		// Columns keep what they've loaded until they're refreshed, as they do as a list
		staleTime: props.loadOnScroll ? Infinity : undefined,
		getNextPageParam: (last) => last.cursor,
		initialPageParam: undefined,
		meta: {
			...getTimelineQueryMeta(props.uid),
		},
	}));

	let grid: HTMLDivElement | undefined;

	createTimelineAutoLoad({
		queryClient,
		uid: () => props.uid,
		params: () => props.params,
		container: () => grid,
	});

	return (
		<>
			<Switch>
				<Match when={timeline.isRefetching}>
					<div class="grid h-13 shrink-0 place-items-center border-b border-divider">
						<CircularProgress />
					</div>
				</Match>
			</Switch>

			<div ref={grid} class="grid grid-cols-3 gap-0.5">
				<For each={timeline.data?.pages.flatMap((page) => page.slices)}>
					{(slice) => {
						const items = slice.items;

						return items.map((item) => {
							return <GalleryItem post={item.post} />;
						});
					}}
				</For>
			</div>

			<Switch>
				<Match when={props.loadOnScroll && timeline.isRefetching}>{null}</Match>

				<Match when={props.loadOnScroll && !timeline.error && (timeline.hasNextPage || timeline.isLoading)}>
					<LimitedPageLoader
						pages={timeline.data?.pages.length ?? 0}
						hasNextPage={timeline.hasNextPage}
						isFetching={timeline.isFetchingNextPage || timeline.isLoading}
						onLoad={() => timeline.fetchNextPage()}
					/>
				</Match>

				<Match when={timeline.isFetchingNextPage || timeline.isLoading}>
					<div class="grid h-13 shrink-0 place-items-center">
						<CircularProgress />
					</div>
				</Match>

				<Match when={timeline.error}>
					{(err) => (
						<GenericErrorView
							padded
							error={err()}
							onRetry={() => {
								const info = getQueryErrorInfo(err());

								if (timeline.isLoadingError || (timeline.isRefetchError && info?.pageParam === undefined)) {
									timeline.refetch();
								} else {
									timeline.fetchNextPage();
								}
							}}
						/>
					)}
				</Match>

				<Match when={timeline.hasNextPage}>
					<button
						disabled={timeline.isRefetching}
						onClick={() => timeline.fetchNextPage()}
						class={loadMoreBtn}
					>
						Show more posts
					</button>
				</Match>

				<Match when={timeline.data}>
					<div class="grid h-13 shrink-0 place-items-center">
						<p class="text-sm text-muted-fg">End of grid</p>
					</div>
				</Match>
			</Switch>
		</>
	);
};

export default TimelineGalleryList;
