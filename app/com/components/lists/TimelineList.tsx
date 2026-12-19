import { Show, createMemo } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import { createInfiniteQuery, createQuery, useQueryClient } from '@mary/solid-query';

import type { SignalizedTimelineItem } from '~/api/models/timeline';
import { type FeedFeedbackTarget, isHiddenByFeedback } from '~/api/mutations/feed-feedback';
import { getFeedInfo, getFeedInfoKey, getInitialFeedInfo } from '~/api/queries/get-feed-info';
import {
	type TimelineParams,
	getTimeline,
	getTimelineKey,
	isFilteredTimeline,
} from '~/api/queries/get-timeline';
import { keepItemsQueryOptions, resetInfiniteData } from '~/api/utils/query';

import { getTimelineQueryMeta } from '../../globals/shared';
import List from '../List';
import { VirtualContainer } from '../VirtualContainer';
import Post from '../items/Post';

import { createTimelineAutoLoad } from './auto-load';

export interface TimelineListProps {
	uid: Did;
	params: TimelineParams;
}

const TimelineList = (props: TimelineListProps) => {
	const queryClient = useQueryClient();

	const timelineDid = createMemo(() => {
		const params = props.params;
		return params.type === 'profile' ? params.actor : undefined;
	});

	const feedUri = createMemo(() => {
		const params = props.params;
		return params.type === 'feed' ? params.uri : undefined;
	});

	const feed = createQuery(() => {
		const uri = feedUri();
		const key = getFeedInfoKey(props.uid, uri ?? '');

		return {
			queryKey: key,
			queryFn: getFeedInfo,
			enabled: uri !== undefined,
			initialDataUpdatedAt: 0,
			initialData: () => getInitialFeedInfo(key),
		};
	});

	const getFeedback = (item: SignalizedTimelineItem): FeedFeedbackTarget | undefined => {
		const uri = feedUri();
		const $feed = feed.data;

		if (uri !== undefined && $feed?.acceptsInteractions.value) {
			return {
				uid: props.uid,
				feed: uri,
				service: $feed.did.value,
				post: item.post.uri,
				feedContext: item.feedContext,
				reqId: item.reqId,
			};
		}
	};

	const isHidden = (item: SignalizedTimelineItem | undefined): boolean => {
		const uri = feedUri();
		return !!item && !!uri && isHiddenByFeedback({ uid: props.uid, feed: uri, post: item.post.uri });
	};

	const timeline = createInfiniteQuery(() => ({
		queryKey: getTimelineKey(props.uid, props.params),
		queryFn: getTimeline,
		...keepItemsQueryOptions,
		staleTime: Infinity,
		getNextPageParam: (last) => last.cursor,
		initialPageParam: undefined,
		meta: {
			...getTimelineQueryMeta(props.uid),
		},
	}));

	let container: HTMLElement | undefined;

	createTimelineAutoLoad({
		queryClient,
		uid: () => props.uid,
		params: () => props.params,
		container: () => container,
	});

	return (
		<List
			ref={(node) => (container = node)}
			data={timeline.data?.pages.flatMap((page) => page.slices)}
			error={timeline.error}
			render={(slice) => {
				const items = slice.items;
				const len = items.length;

				return items.map((item, idx) => (
					<Show when={!isHidden(item)}>
						<VirtualContainer estimateHeight={98.8}>
							<Post
								interactive
								post={/* @once */ item.post}
								parent={/* @once */ item.reply?.parent}
								reason={/* @once */ item.reason}
								prev={idx !== 0 && !isHidden(items[idx - 1])}
								next={idx !== len - 1 && !isHidden(items[idx + 1])}
								timelineDid={timelineDid()}
								feedback={getFeedback(item)}
							/>
						</VirtualContainer>
					</Show>
				));
			}}
			hasNextPage={timeline.hasNextPage}
			isFetchingNextPage={timeline.isFetchingNextPage || timeline.isLoading}
			pages={isFilteredTimeline(props.params) ? (timeline.data?.pages.length ?? 0) : undefined}
			isRefreshing={timeline.isRefetching}
			onEndReached={() => timeline.fetchNextPage()}
			onRefresh={() => {
				resetInfiniteData(queryClient, getTimelineKey(props.uid, props.params));
				timeline.refetch();
			}}
		/>
	);
};

export default TimelineList;
