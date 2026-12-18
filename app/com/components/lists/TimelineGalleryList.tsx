import { For, Match, Switch, createRenderEffect, untrack } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import { createInfiniteQuery, createQuery, useQueryClient } from '@mary/solid-query';

import {
	type TimelineParams,
	getTimeline,
	getTimelineKey,
	getTimelineLatest,
	getTimelineLatestKey,
	isTimelineStale,
} from '~/api/queries/get-timeline';
import { getQueryErrorInfo, resetInfiniteData } from '~/api/utils/query';

import { getTimelineQueryMeta } from '../../globals/shared';
import { loadMoreBtn, loadNewBtn } from '../../primitives/interactive';
import CircularProgress from '../CircularProgress';
import LimitedPageLoader from '../LimitedPageLoader';
import GalleryItem from '../items/GalleryItem';
import GenericErrorView from '../views/GenericErrorView';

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
		// Columns keep what they've loaded until they're refreshed, as they do as a list
		staleTime: props.loadOnScroll ? Infinity : undefined,
		getNextPageParam: (last) => last.cursor,
		initialPageParam: undefined,
		meta: {
			...getTimelineQueryMeta(props.uid),
		},
	}));

	const latest = createQuery(() => {
		const $timeline = timeline.data;

		return {
			queryKey: getTimelineLatestKey(props.uid, props.params),
			queryFn: getTimelineLatest,
			staleTime: 30_000,
			enabled: $timeline !== undefined,
			refetchOnWindowFocus: (query) => {
				return !isTimelineStale($timeline, query.state.data);
			},
			refetchInterval: (query) => {
				if (!isTimelineStale($timeline, query.state.data)) {
					// 1 minute, or 5 minutes
					return !document.hidden ? 60_000 : 5 * 60_000;
				}

				return false;
			},
		};
	});

	createRenderEffect((prev: typeof timeline.data | 0) => {
		const next = timeline.data;

		if (prev !== 0 && next) {
			const pages = next.pages;
			const length = pages.length;

			if (length === 1) {
				queryClient.setQueryData(
					getTimelineLatestKey(props.uid, props.params),
					{ topUri: pages[0].topUri },
					{ updatedAt: untrack(() => timeline.dataUpdatedAt) },
				);
			}
		}

		return next;
	}, 0 as const);

	return (
		<>
			<Switch>
				<Match when={timeline.isRefetching}>
					<div class="grid h-13 shrink-0 place-items-center border-b border-divider">
						<CircularProgress />
					</div>
				</Match>

				<Match when={isTimelineStale(timeline.data, latest.data)}>
					<button
						onClick={() => {
							resetInfiniteData(queryClient, getTimelineKey(props.uid, props.params));
							timeline.refetch();
						}}
						class={loadNewBtn}
					>
						{props.loadOnScroll ? 'Show new items' : 'Show new posts'}
					</button>
				</Match>
			</Switch>

			<div class="grid grid-cols-3 gap-0.5">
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
