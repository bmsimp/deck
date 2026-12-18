import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppBskyFeedDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';
import { type InfiniteData, QueryClient } from '@mary/solid-query';

import {
	type TimelineLatestResult,
	type TimelinePage,
	type TimelineParams,
	getTimelineKey,
	getTimelineLatestKey,
	isTimelineStale,
} from '../queries/get-timeline';
import { mergePost } from '../stores/posts';

import { updatePostBookmark } from './bookmark-post';

const UID = 'did:plc:mememememememememememe';
const OTHER_UID = 'did:plc:otherotherotherotherothe';
const DID = 'did:plc:alicealicealicealicealic';
const CID = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

const server = vi.hoisted(() => ({
	calls: [] as [uid: string, name: string, input: object][],
	failing: false,
}));

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async (uid: string) => ({
			rpc: {
				post: async (name: string, { input }: { input: object }) => {
					server.calls.push([uid, name, input]);

					return server.failing
						? { ok: false, status: 500, headers: new Headers(), data: { error: 'InternalServerError' } }
						: { ok: true, status: 200, headers: new Headers(), data: null };
				},
			},
		}),
	},
}));
vi.mock('../globals/platform', () => ({ systemLanguages: ['en'] }));

const bookmarks: TimelineParams = { type: 'bookmarks' };

let count = 0;
const createPost = (
	uid: Did = UID,
	viewer?: AppBskyFeedDefs.ViewerState,
	embed?: AppBskyFeedDefs.PostView['embed'],
) => {
	return mergePost(uid, {
		embed,
		uri: `at://${DID}/app.bsky.feed.post/post${count++}`,
		cid: CID,
		author: { did: DID, handle: 'alice.test' },
		record: { $type: 'app.bsky.feed.post', text: 'hello', createdAt: '2026-12-16T10:00:00.000Z' },
		indexedAt: '2026-12-16T10:00:00.000Z',
		viewer,
	});
};

type Post = ReturnType<typeof createPost>;

let client: QueryClient;

/** Opens a column that has loaded these pages of posts */
const openColumn = (uid: Did, params: TimelineParams, pages: Post[][]) => {
	const topUri = pages[0][0]?.uri;

	client.setQueryData<InfiniteData<TimelinePage>>(getTimelineKey(uid, params), {
		pages: pages.map((posts, idx) => ({
			cursor: idx < pages.length - 1 ? `${idx}` : undefined,
			topUri: posts[0]?.uri,
			slices: posts.map((post) => ({ items: [{ post, reason: undefined }] })),
		})),
		pageParams: pages.map((_, idx) => (idx ? `${idx - 1}` : undefined)),
	});
	client.setQueryData<TimelineLatestResult>(getTimelineLatestKey(uid, params), { topUri });
};

const getColumn = (uid: Did, params: TimelineParams) => {
	const data = client.getQueryData<InfiniteData<TimelinePage>>(getTimelineKey(uid, params));
	const latest = client.getQueryData<TimelineLatestResult>(getTimelineLatestKey(uid, params));

	return {
		uris: data?.pages.flatMap((page) => page.slices.flatMap((slice) => slice.items.map((x) => x.post.uri))),
		hasNewData: !!isTimelineStale(data, latest),
	};
};

beforeEach(() => {
	server.calls = [];
	server.failing = false;
	client = new QueryClient();
});

describe('updatePostBookmark', () => {
	it('shows the post as bookmarked before the server answers', async () => {
		const post = createPost();

		const promise = updatePostBookmark(client, post, true);
		expect(post.viewer.bookmarked.value).toBe(true);

		await promise;
		expect(post.viewer.bookmarked.value).toBe(true);
		expect(server.calls).toEqual([[UID, 'app.bsky.bookmark.createBookmark', { uri: post.uri, cid: CID }]]);
	});

	it('removes the bookmark', async () => {
		const post = createPost(UID, { bookmarked: true });

		const promise = updatePostBookmark(client, post, false);
		expect(post.viewer.bookmarked.value).toBe(false);

		await promise;
		expect(post.viewer.bookmarked.value).toBe(false);
		expect(server.calls).toEqual([[UID, 'app.bsky.bookmark.deleteBookmark', { uri: post.uri }]]);
	});

	it.each([true, false])('goes back when the server refuses (bookmarking: %s)', async (bookmarking) => {
		server.failing = true;

		const saved = createPost(UID, { bookmarked: true });
		const post = bookmarking ? createPost() : saved;
		openColumn(UID, bookmarks, [[saved]]);

		await expect(updatePostBookmark(client, post, bookmarking)).rejects.toThrow();

		await vi.waitFor(() => expect(!!post.viewer.bookmarked.value).toBe(!bookmarking));
		expect(getColumn(UID, bookmarks).uris).toEqual([saved.uri]);
	});
});

describe('an open Bookmarks column', () => {
	it('gets a new bookmark at the top', async () => {
		const [first, second, post] = [createPost(), createPost(), createPost()];
		openColumn(UID, bookmarks, [[first], [second]]);

		await updatePostBookmark(client, post, true);

		expect(getColumn(UID, bookmarks)).toEqual({
			uris: [post.uri, first.uri, second.uri],
			hasNewData: false,
		});
	});

	it('gets the first bookmark', async () => {
		const post = createPost();
		openColumn(UID, bookmarks, [[]]);

		await updatePostBookmark(client, post, true);

		expect(getColumn(UID, bookmarks)).toEqual({ uris: [post.uri], hasNewData: false });
	});

	it('never lists a post twice', async () => {
		const [first, post] = [createPost(), createPost()];
		openColumn(UID, bookmarks, [[first, post]]);

		await updatePostBookmark(client, post, true);

		expect(getColumn(UID, bookmarks).uris).toEqual([post.uri, first.uri]);
	});

	it.each([0, 1, 2])('loses a removed bookmark (at position %i)', async (idx) => {
		const posts = [0, 1, 2].map(() => createPost(UID, { bookmarked: true }));
		openColumn(UID, bookmarks, [[posts[0]], [posts[1], posts[2]]]);

		await updatePostBookmark(client, posts[idx], false);

		expect(getColumn(UID, bookmarks)).toEqual({
			uris: posts.filter((_, i) => i !== idx).map((post) => post.uri),
			hasNewData: false,
		});
	});

	// The server's answer to these was made before the bookmark changed
	const startLoading = (posts: Post[]) => {
		const page = Promise.withResolvers<TimelinePage>();
		const latest = Promise.withResolvers<TimelineLatestResult>();

		const loading = Promise.allSettled([
			client.fetchInfiniteQuery({
				queryKey: getTimelineKey(UID, bookmarks),
				queryFn: () => page.promise,
				initialPageParam: undefined,
			}),
			client.fetchQuery({
				queryKey: getTimelineLatestKey(UID, bookmarks),
				queryFn: () => latest.promise,
			}),
		]);

		return async () => {
			page.resolve({
				cursor: undefined,
				topUri: posts[0]?.uri,
				slices: posts.map((post) => ({ items: [{ post, reason: undefined }] })),
			});
			latest.resolve({ topUri: posts[0]?.uri });

			await loading;
		};
	};

	it.each(['opened', 'refreshed'])('keeps changes made while it is being %s', async (how) => {
		const [kept, removed] = [0, 1].map(() => createPost(UID, { bookmarked: true }));
		const [first, second, undone] = [createPost(), createPost(), createPost()];

		if (how === 'refreshed') {
			openColumn(UID, bookmarks, [[removed, kept]]);
		}

		const finishLoading = startLoading([removed, kept]);
		const changes = [
			updatePostBookmark(client, removed, false),
			updatePostBookmark(client, first, true),
			updatePostBookmark(client, second, true),
			updatePostBookmark(client, undone, true).then(() => updatePostBookmark(client, undone, false)),
		];
		await vi.waitFor(() => expect(server.calls).toHaveLength(5));
		await finishLoading();
		await Promise.all(changes);

		await vi.waitFor(() => {
			expect(getColumn(UID, bookmarks)).toEqual({
				uris: [second.uri, first.uri, kept.uri],
				hasNewData: false,
			});
		});
	});

	it('is left alone when it belongs to another account, like every other column', async () => {
		const [theirs, searched] = [createPost(OTHER_UID), createPost()];
		const search: TimelineParams = { type: 'search', query: 'x', sort: 'top' };
		openColumn(OTHER_UID, bookmarks, [[theirs]]);
		openColumn(UID, search, [[searched]]);

		await updatePostBookmark(client, createPost(), true);
		await updatePostBookmark(client, searched, false);

		expect(getColumn(OTHER_UID, bookmarks).uris).toEqual([theirs.uri]);
		expect(getColumn(UID, search).uris).toEqual([searched.uri]);
	});
});

describe('an open Bookmarks column shown as a grid', () => {
	const grid: TimelineParams = { type: 'bookmarks', grid: true };
	const images = {
		$type: 'app.bsky.embed.images#view' as const,
		images: [{ thumb: 'https://cdn.test/t.jpg', fullsize: 'https://cdn.test/f.jpg', alt: '' }],
	} as AppBskyFeedDefs.PostView['embed'];

	it('gets a new bookmark with a photo at the top right away', async () => {
		const [first, post] = [createPost(UID, undefined, images), createPost(UID, undefined, images)];
		openColumn(UID, grid, [[first]]);

		await updatePostBookmark(client, post, true);

		expect(getColumn(UID, grid)).toEqual({ uris: [post.uri, first.uri], hasNewData: false });
	});

	it("doesn't get a bookmark that it wouldn't show", async () => {
		const first = createPost(UID, undefined, images);
		openColumn(UID, grid, [[first]]);

		await updatePostBookmark(client, createPost(), true);

		expect(getColumn(UID, grid)).toEqual({ uris: [first.uri], hasNewData: false });
	});

	it('loses a removed bookmark right away', async () => {
		const [kept, removed] = [0, 1].map(() => createPost(UID, { bookmarked: true }, images));
		openColumn(UID, grid, [[removed, kept]]);

		await updatePostBookmark(client, removed, false);

		expect(getColumn(UID, grid)).toEqual({ uris: [kept.uri], hasNewData: false });
	});
});
