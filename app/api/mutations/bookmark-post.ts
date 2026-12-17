import { ok } from '@atcute/client';
import type { InfiniteData, QueryClient } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import {
	type BookmarksTimelineParams,
	type TimelineLatestResult,
	type TimelinePage,
	getTimelineKey,
	getTimelineLatestKey,
} from '../queries/get-timeline';
import type { SignalizedPost } from '../stores/posts';
import { updateBookmarksTimeline } from '../updaters/bookmarks';
import { createToggleMutation } from '../utils/toggle-mutation';

const createPostBookmarkMutation = (post: SignalizedPost) => {
	return createToggleMutation({
		initialState: () => post.viewer.bookmarked.value ?? false,
		mutate: async (_prevBookmarked, shouldBookmark) => {
			const agent = await multiagent.connect(post.uid);

			if (shouldBookmark) {
				await ok(
					agent.rpc.post('app.bsky.bookmark.createBookmark', {
						as: null,
						input: { uri: post.uri, cid: post.cid.value },
					}),
				);
			} else {
				await ok(
					agent.rpc.post('app.bsky.bookmark.deleteBookmark', {
						as: null,
						input: { uri: post.uri },
					}),
				);
			}

			return shouldBookmark;
		},
		finalize: (bookmarked) => {
			post.viewer.bookmarked.value = bookmarked;
		},
	});
};

const mutations = new WeakMap<SignalizedPost, ReturnType<typeof createPostBookmarkMutation>>();

/** What the server last accepted */
const confirmed = new WeakMap<SignalizedPost, boolean>();

const updateBookmarksColumn = async (queryClient: QueryClient, post: SignalizedPost) => {
	const uid = post.uid;
	const params: BookmarksTimelineParams = { type: 'bookmarks' };
	const latestKey = getTimelineLatestKey(uid, params);

	await queryClient.cancelQueries({ queryKey: latestKey });

	const data = queryClient.setQueryData<InfiniteData<TimelinePage>>(getTimelineKey(uid, params), (data) => {
		return data && updateBookmarksTimeline(data, post, confirmed.get(post)!);
	});

	if (data) {
		// Otherwise the column offers to show new items, which are the ones it already shows
		queryClient.setQueryData<TimelineLatestResult>(latestKey, { topUri: data.pages[0].topUri });
	}
};

/** The load that's running for the account's Bookmarks column, if there's one. */
const getRunningLoad = (queryClient: QueryClient, post: SignalizedPost) => {
	const queryKey = getTimelineKey(post.uid, { type: 'bookmarks' });
	const query = queryClient.getQueryCache().find({ queryKey });

	// `fetch` returns the running promise instead of starting another load
	return query?.state.fetchStatus === 'fetching' ? query.fetch() : undefined;
};

/** Bookmarks are private to the account that loaded the post. */
export const updatePostBookmark = async (
	queryClient: QueryClient,
	post: SignalizedPost,
	bookmarked: boolean,
) => {
	let mutate = mutations.get(post);
	if (!mutate) {
		mutations.set(post, (mutate = createPostBookmarkMutation(post)));
	}

	const promise = mutate(bookmarked);
	post.viewer.bookmarked.value = bookmarked;

	await promise;
	confirmed.set(post, bookmarked);

	// Update the column instead of loading it again, as Bluesky takes a moment to list a new bookmark
	const loading = getRunningLoad(queryClient, post);
	await updateBookmarksColumn(queryClient, post);

	// That load started before the change and replaces what the column has
	loading?.catch(() => {}).then(() => updateBookmarksColumn(queryClient, post));
};
