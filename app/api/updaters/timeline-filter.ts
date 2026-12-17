import type { AppBskyFeedPost } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';
import { type InfiniteData, type QueryClient } from '@mary/solid-query';

import type { SignalizedTimelineItem, TimelineSlice } from '~/api/models/timeline';
import { type ProfileMute, isMutingQuoteposts, isMutingReposts } from '~/api/mutations/mute-profile';
import type { TimelinePage, getTimelineKey } from '~/api/queries/get-timeline';
import { getCollectionId } from '~/api/utils/misc';

import { produce } from '~/utils/immer';

type PostRecord = AppBskyFeedPost.Main;

export const produceTimelineFilter = (did: Did) => {
	const isSliceMatching = (slice: TimelineSlice) => {
		const items = slice.items;

		for (let k = items.length - 1; k >= 0; k--) {
			const item = items[k];

			if (item.reason?.$type == 'app.bsky.feed.defs#reasonRepost') {
				if (item.reason.by.did === did) {
					return true;
				}
			}

			if (item.post.author.did === did) {
				return true;
			}
		}

		return false;
	};

	const updateTimeline = produce((draft: InfiniteData<TimelinePage>) => {
		const pages = draft.pages;

		for (let i = 0, il = pages.length; i < il; i++) {
			const page = pages[i];
			const slices = page.slices;

			for (let j = slices.length - 1; j >= 0; j--) {
				const slice = slices[j];

				if (isSliceMatching(slice)) {
					slices.splice(j, 1);
				}
			}
		}
	});

	return updateTimeline;
};

/** Whether the post quotes another post, whether or not that post can still be seen */
const isQuotePost = (record: PostRecord) => {
	const embed = record.embed;

	const ref =
		embed?.$type === 'app.bsky.embed.record'
			? embed.record
			: embed?.$type === 'app.bsky.embed.recordWithMedia'
				? embed.record.record
				: undefined;

	return ref !== undefined && getCollectionId(ref.uri) === 'app.bsky.feed.post';
};

/**
 * Removes what a scoped mute hides from the account's loaded home, feed and list
 * columns. Bluesky leaves scoped mutes out of profiles, search, quotes and
 * bookmarks, so those columns are left alone.
 */
export const removeScopedMutedPosts = (queryClient: QueryClient, uid: Did, did: Did, mute: ProfileMute) => {
	const reposts = isMutingReposts(mute);
	const quoteposts = isMutingQuoteposts(mute);

	if (!reposts && !quoteposts) {
		return;
	}

	const isItemMatching = (item: SignalizedTimelineItem) => {
		const reason = item.reason;
		const post = item.post;

		if (reposts && reason?.$type === 'app.bsky.feed.defs#reasonRepost' && reason.by.did === did) {
			return true;
		}

		return quoteposts && post.author.did === did && isQuotePost(post.record.value);
	};

	const updateTimeline = produce((draft: InfiniteData<TimelinePage>) => {
		for (const page of draft.pages) {
			const slices = page.slices;

			for (let j = slices.length - 1; j >= 0; j--) {
				// Only the matching posts go, so the rest of a thread stays.
				const items = slices[j].items;

				for (let k = items.length - 1; k >= 0; k--) {
					if (isItemMatching(items[k])) {
						items.splice(k, 1);
					}
				}

				if (items.length === 0) {
					slices.splice(j, 1);
				}
			}
		}
	});

	queryClient.setQueriesData<InfiniteData<TimelinePage>>(
		{
			predicate: (query) => {
				const [t, u, p] = query.queryKey as ReturnType<typeof getTimelineKey>;

				return (
					t === 'getTimeline' && u === uid && (p.type === 'home' || p.type === 'feed' || p.type === 'list')
				);
			},
		},
		(data) => data && updateTimeline(data),
	);
};
