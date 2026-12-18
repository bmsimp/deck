import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppBskyFeedDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';
import { type InfiniteData, QueryClient } from '@mary/solid-query';

import {
	type TimelinePage,
	type TimelineParams,
	applyTimelineUpdate,
	fetchTimelineUpdate,
	getTimelineKey,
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
	/** What Bluesky lists as bookmarked */
	bookmarks: [] as object[],
}));

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async (uid: string) => ({
			rpc: {
				get: async () => ({
					ok: true,
					status: 200,
					headers: new Headers(),
					data: { bookmarks: server.bookmarks },
				}),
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

/** What Bluesky sends for each post */
const views = new Map<string, AppBskyFeedDefs.PostView>();

let count = 0;
const createPost = (
	uid: Did = UID,
	viewer?: AppBskyFeedDefs.ViewerState,
	embed?: AppBskyFeedDefs.PostView['embed'],
) => {
	const view: AppBskyFeedDefs.PostView = {
		embed,
		uri: `at://${DID}/app.bsky.feed.post/post${count++}`,
		cid: CID,
		author: { did: DID, handle: 'alice.test' },
		record: { $type: 'app.bsky.feed.post', text: 'hello', createdAt: '2026-12-16T10:00:00.000Z' },
		indexedAt: '2026-12-16T10:00:00.000Z',
		viewer,
	};

	views.set(view.uri, view);
	return mergePost(uid, view);
};

type Post = ReturnType<typeof createPost>;

let client: QueryClient;

/** Opens a column that has loaded these pages of posts */
const openColumn = (uid: Did, params: TimelineParams, pages: Post[][]) => {
	client.setQueryData<InfiniteData<TimelinePage>>(getTimelineKey(uid, params), {
		pages: pages.map((posts, idx) => ({
			cursor: idx < pages.length - 1 ? `${idx}` : undefined,
			topUri: posts[0]?.uri,
			slices: posts.map((post) => ({ items: [{ post, reason: undefined }] })),
		})),
		pageParams: pages.map((_, idx) => (idx ? `${idx - 1}` : undefined)),
	});
};

const getColumn = (uid: Did, params: TimelineParams) => {
	const data = client.getQueryData<InfiniteData<TimelinePage>>(getTimelineKey(uid, params));

	return {
		uris: data?.pages.flatMap((page) => page.slices.flatMap((slice) => slice.items.map((x) => x.post.uri))),
	};
};

/** Auto-loads the column once, with Bluesky listing these posts as bookmarked */
const autoLoad = async (uid: Did, params: TimelineParams, listed: Post[]) => {
	server.bookmarks = listed.map((post) => ({
		subject: { uri: post.uri, cid: CID },
		createdAt: '2026-12-17T10:00:00.000Z',
		item: { $type: 'app.bsky.feed.defs#postView', ...views.get(post.uri) },
	}));

	const key = getTimelineKey(uid, params);
	const data = client.getQueryData<InfiniteData<TimelinePage>>(key)!;
	const update = await fetchTimelineUpdate(key, data, {
		signal: new AbortController().signal,
		meta: undefined,
	});
	const change = applyTimelineUpdate(data, update);

	if (change.type !== 'none') {
		client.setQueryData(key, change.data);
	}

	return change.type;
};

beforeEach(() => {
	server.calls = [];
	server.failing = false;
	server.bookmarks = [];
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
		});
	});

	it('gets the first bookmark', async () => {
		const post = createPost();
		openColumn(UID, bookmarks, [[]]);

		await updatePostBookmark(client, post, true);

		expect(getColumn(UID, bookmarks)).toEqual({ uris: [post.uri] });
	});

	it.each([
		['before Bluesky lists it', false],
		['once Bluesky lists it', true],
	])('still lists a new bookmark once after auto-loading %s', async (_, listed) => {
		const [first, post] = [createPost(), createPost()];
		openColumn(UID, bookmarks, [[first]]);

		await updatePostBookmark(client, post, true);
		expect(await autoLoad(UID, bookmarks, listed ? [post, first] : [first])).not.toBe('gap');

		expect(getColumn(UID, bookmarks).uris).toEqual([post.uri, first.uri]);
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
		});
	});

	// The server's answer to these was made before the bookmark changed
	const startLoading = (posts: Post[]) => {
		const page = Promise.withResolvers<TimelinePage>();

		const loading = client
			.fetchInfiniteQuery({
				queryKey: getTimelineKey(UID, bookmarks),
				queryFn: () => page.promise,
				initialPageParam: undefined,
			})
			.catch(() => {});

		return async () => {
			page.resolve({
				cursor: undefined,
				topUri: posts[0]?.uri,
				slices: posts.map((post) => ({ items: [{ post, reason: undefined }] })),
			});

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

		expect(getColumn(UID, grid)).toEqual({ uris: [post.uri, first.uri] });
	});

	it("doesn't get a bookmark that it wouldn't show", async () => {
		const first = createPost(UID, undefined, images);
		openColumn(UID, grid, [[first]]);

		await updatePostBookmark(client, createPost(), true);

		expect(getColumn(UID, grid)).toEqual({ uris: [first.uri] });
	});

	it('loses a removed bookmark right away', async () => {
		const [kept, removed] = [0, 1].map(() => createPost(UID, { bookmarked: true }, images));
		openColumn(UID, grid, [[removed, kept]]);

		await updatePostBookmark(client, removed, false);

		expect(getColumn(UID, grid)).toEqual({ uris: [kept.uri] });
	});
});
