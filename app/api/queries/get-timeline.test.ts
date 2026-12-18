import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AppBskyFeedDefs } from '@atcute/bluesky';
import type { InfiniteData } from '@mary/solid-query';

import { DEFAULT_MODERATION_LABELER } from '../globals/defaults';
import { type KeywordFilter, PreferenceHide } from '../moderation';
import { createModerationOptions } from '../moderation/options';
import { type MutedWord, parsePreferences } from '../preferences';

import {
	type TimelineChange,
	type TimelinePage,
	type TimelineParams,
	applyTimelineUpdate,
	fetchTimelineUpdate,
	getTimeline,
	getTimelineKey,
} from './get-timeline';

const UID = 'did:plc:mememememememememememe';
const DID = 'did:plc:alicealicealicealicealic';

const ORIGINAL_CID = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const EDITED_CID = 'bafyreibbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

const server = vi.hoisted(() => ({
	feed: [] as object[],
	cursor: undefined as string | undefined,
	startCursor: undefined as string | undefined,
	bookmarks: [] as object[],
	requests: [] as [name: string, params: object][],
}));

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async () => ({
			rpc: {
				get: async (name: string, { params }: { params: object }) => {
					server.requests.push([name, params]);

					return {
						ok: true,
						status: 200,
						data: {
							feed: server.feed,
							cursor: server.cursor,
							startCursor: server.startCursor,
							posts: server.feed.map((item: any) => item.post),
							bookmarks: server.bookmarks,
						},
					};
				},
			},
		}),
	},
}));
vi.mock('../globals/platform', () => ({ systemLanguages: ['en'] }));

const params: TimelineParams = {
	type: 'list',
	uri: `at://${DID}/app.bsky.graph.list/3mabclist`,
	showReplies: true,
	showQuotes: true,
};

const item = (rkey: string, cid: string): AppBskyFeedDefs.FeedViewPost => {
	return {
		post: {
			uri: `at://${DID}/app.bsky.feed.post/${rkey}`,
			cid,
			author: { did: DID, handle: 'alice.test' },
			record: { $type: 'app.bsky.feed.post', text: rkey, createdAt: '2026-12-16T10:00:00.000Z' },
			indexedAt: '2026-12-16T10:00:00.000Z',
		},
	};
};

const fetchTimeline = async () => {
	const page = await getTimeline({
		queryKey: getTimelineKey(UID, params),
		signal: new AbortController().signal,
		pageParam: undefined,
		direction: 'forward',
		meta: undefined,
	} as any);

	return { pages: [page], pageParams: [undefined] };
};

/** Checks for new posts in a column that holds this data, as a server answering with `response` */
const check = async (
	data: InfiniteData<TimelinePage>,
	response: { feed: object[]; cursor?: string; startCursor?: string },
	timeline: TimelineParams = params,
) => {
	server.feed = response.feed;
	server.cursor = response.cursor;
	server.startCursor = response.startCursor;

	const update = await fetchTimelineUpdate(getTimelineKey(UID, timeline), data, {
		signal: new AbortController().signal,
		meta: undefined,
	});

	return applyTimelineUpdate(data, update);
};

const textsOf = (change: TimelineChange) => {
	return change.type === 'none'
		? undefined
		: change.data.pages.flatMap((page) =>
				page.slices.flatMap((slice) => slice.items.map((x) => x.post.record.value.text)),
			);
};

afterEach(() => {
	server.feed = [];
	server.cursor = undefined;
	server.startCursor = undefined;
	server.requests = [];
});

describe('auto-load', () => {
	const feedParams: TimelineParams = {
		type: 'feed',
		uri: `at://${DID}/app.bsky.feed.generator/cats`,
		showReplies: true,
		showReposts: true,
		showQuotes: true,
	};

	const open = async (timeline: TimelineParams, rkeys: string[], startCursor?: string) => {
		server.feed = rkeys.map((rkey) => item(rkey, ORIGINAL_CID));
		server.startCursor = startCursor;

		const page = await getTimeline({
			queryKey: getTimelineKey(UID, timeline),
			signal: new AbortController().signal,
			pageParam: undefined,
			direction: 'forward',
			meta: undefined,
		} as any);

		server.requests = [];
		return { pages: [page], pageParams: [undefined] };
	};

	const posts = (...rkeys: string[]) => rkeys.map((rkey) => item(rkey, ORIGINAL_CID));

	it('puts new posts above the known top post', async () => {
		const data = await open(feedParams, ['top', 'old']);
		const change = await check(data, { feed: posts('new 2', 'new 1', 'top', 'old') }, feedParams);

		expect(change.type).toBe('newer');
		expect(textsOf(change)).toEqual(['new 2', 'new 1', 'top', 'old']);
	});

	it('changes nothing when there is no newer post', async () => {
		const data = await open(feedParams, ['top', 'old']);

		expect(await check(data, { feed: posts('top', 'old') }, feedParams)).toEqual({ type: 'none' });
		expect(await check(data, { feed: [] }, feedParams)).toEqual({ type: 'none' });
	});

	it('ignores an edit to the top post', async () => {
		const data = await open(feedParams, ['top']);
		const change = await check(data, { feed: [item('top', EDITED_CID)] }, feedParams);

		expect(change).toEqual({ type: 'none' });
	});

	it('finds a gap when the known top post is not in the fresh page', async () => {
		const data = await open(feedParams, ['top', 'old']);
		const change = await check(data, { feed: posts('new 2', 'new 1'), cursor: 'next' }, feedParams);

		expect(change.type).toBe('gap');
		expect(textsOf(change)).toEqual(['new 2', 'new 1']);
		expect(change.type !== 'none' && change.data.pages[0].cursor).toBe('next');
	});

	it('never lists a post twice', async () => {
		const data = await open(feedParams, ['top', 'old']);
		const change = await check(data, { feed: posts('old', 'new', 'top') }, feedParams);

		expect(textsOf(change)).toEqual(['new', 'top', 'old']);
	});

	it('sends no `since` to feeds that have none', async () => {
		const data = await open(feedParams, ['top'], 'start');
		await check(data, { feed: posts('top') }, feedParams);

		expect(server.requests).toEqual([
			['app.bsky.feed.getFeed', { feed: feedParams.uri, cursor: undefined, limit: 50 }],
		]);
	});

	describe.each<TimelineParams>([
		params,
		{
			type: 'home',
			algorithm: 'reverse-chronological',
			showReplies: true,
			showReposts: true,
			showQuotes: true,
		},
	])('in a $type column', (timeline) => {
		const method = timeline.type === 'home' ? 'app.bsky.feed.getTimeline' : 'app.bsky.feed.getListFeed';

		it('asks only for posts since the top one', async () => {
			const data = await open(timeline, ['top', 'old'], 'start 1');

			// Every newer post is there when the cursor comes back as `since`
			const change = await check(
				data,
				{ feed: posts('new'), cursor: 'start 1', startCursor: 'start 2' },
				timeline,
			);
			expect(server.requests).toEqual([[method, expect.objectContaining({ since: 'start 1', limit: 50 })]]);
			expect(textsOf(change)).toEqual(['new', 'top', 'old']);

			server.requests = [];
			await check(change.type !== 'none' ? change.data : data, { feed: [], cursor: 'start 2' }, timeline);
			expect(server.requests).toEqual([[method, expect.objectContaining({ since: 'start 2' })]]);
		});

		it('looks for the top post when the column changed during the check', async () => {
			const data = await open(timeline, ['top', 'old'], 'start 1');

			server.feed = posts('new');
			server.cursor = 'start 1';
			server.startCursor = 'start 2';
			const update = await fetchTimelineUpdate(getTimelineKey(UID, timeline), data, {
				signal: new AbortController().signal,
				meta: undefined,
			});

			// Meanwhile the column started over from a fresh page, which has the new post
			const fresh = await open(timeline, ['new', 'top', 'old'], 'start 2');

			expect(applyTimelineUpdate(fresh, update)).toEqual({ type: 'none' });
		});

		it('finds a gap when there were more new posts than a page', async () => {
			const data = await open(timeline, ['top'], 'start 1');
			const change = await check(
				data,
				{ feed: posts('new'), cursor: 'below new', startCursor: 'start 2' },
				timeline,
			);

			expect(change.type).toBe('gap');
			expect(textsOf(change)).toEqual(['new']);
		});

		it("doesn't repeat posts when the server ignores `since`", async () => {
			const data = await open(timeline, ['top', 'old'], 'start 1');
			const change = await check(data, { feed: posts('new', 'top', 'old'), cursor: 'below old' }, timeline);

			expect(change.type).toBe('newer');
			expect(textsOf(change)).toEqual(['new', 'top', 'old']);
		});
	});
});

describe('what a feed says about its posts', () => {
	it('is kept on each of them, to be sent back with feedback', async () => {
		server.feed = [
			{ ...item('3mabcone', ORIGINAL_CID), feedContext: 'topic:cats', reqId: 'req-1' },
			{ ...item('3mabctwo', ORIGINAL_CID), feedContext: 'topic:dogs', reqId: 'req-1' },
			item('3mabcthree', ORIGINAL_CID),
		];

		const { pages } = await fetchTimeline();
		const items = pages[0].slices.flatMap((slice) => slice.items);

		expect(items.map((item) => [item.feedContext, item.reqId])).toEqual([
			['topic:cats', 'req-1'],
			['topic:dogs', 'req-1'],
			[undefined, undefined],
		]);
	});
});

describe('labels on the author', () => {
	const label = {
		src: DEFAULT_MODERATION_LABELER,
		uri: DID,
		val: 'porn',
		cts: '2026-12-16T10:00:00.000Z',
	} as const;

	const labeled = () => {
		const post = item('labeled', ORIGINAL_CID);
		post.post.author.labels = [label];
		return post;
	};

	const quoting = (withMedia: boolean, quoted: object) => {
		const post = item('quote', ORIGINAL_CID);
		const record = {
			$type: 'app.bsky.embed.record#view',
			record: { $type: 'app.bsky.embed.record#viewRecord', ...quoted },
		};

		post.post.embed = (
			withMedia ? { $type: 'app.bsky.embed.recordWithMedia#view', record, media: {} } : record
		) as any;
		return post;
	};

	const load = async (params: TimelineParams, post = labeled()) => {
		server.feed = [post];

		const device = { keywords: [], hideReposts: [], tempMutes: {} };
		const page = await getTimeline({
			queryKey: getTimelineKey(UID, params),
			signal: new AbortController().signal,
			pageParam: undefined,
			direction: 'forward',
			meta: { moderation: createModerationOptions(UID, undefined, device, () => undefined) },
		} as any);

		return page.slices.length;
	};

	it('hide their posts from feeds', async () => {
		expect(await load(params)).toBe(0);
		expect(await load({ type: 'search', query: 'x', sort: 'top' })).toBe(0);
	});

	it.each([false, true])('hide posts that quote them (with media: %s)', async (withMedia) => {
		const author = { did: 'did:plc:quotedquotedquotedquoted', handle: 'quoted.test' };

		expect(await load(params, quoting(withMedia, { author }))).toBe(1);
		expect(await load(params, quoting(withMedia, { author: { ...author, labels: [label] } }))).toBe(0);
		expect(await load(params, quoting(withMedia, { author, labels: [label] }))).toBe(0);
	});

	it("leave the user's own posts that quote them", async () => {
		const post = quoting(false, { author: { did: DID, handle: 'quoted.test', labels: [label] } });
		post.post.author.did = UID;

		expect(await load(params, post)).toBe(1);
	});

	it('leave their posts on their own profile', async () => {
		expect(await load({ type: 'profile', actor: DID, tab: 'media' })).toBe(1);
	});
});

describe('muted words', () => {
	const OTHER_UID = 'did:plc:otherotherotherotherothe';

	const mute = (value: string, extra?: Partial<MutedWord>): MutedWord => {
		return { value, targets: ['tag', 'content'], ...extra };
	};

	const load = async (
		uid: typeof UID | typeof OTHER_UID,
		words: MutedWord[],
		keywords: KeywordFilter[] = [],
		timeline: TimelineParams = params,
	) => {
		const prefs = parsePreferences([{ $type: 'app.bsky.actor.defs#mutedWordsPref', items: words }]);
		const device = { keywords, hideReposts: [], tempMutes: {} };

		const page = await getTimeline({
			queryKey: getTimelineKey(uid, timeline),
			signal: new AbortController().signal,
			pageParam: undefined,
			direction: 'forward',
			meta: { moderation: createModerationOptions(uid, prefs, device, () => undefined) },
		} as any);

		return page.slices.flatMap((slice) => slice.items.map((item) => item.post.record.value.text));
	};

	const feed = () => [item('cats', ORIGINAL_CID), item('dogs', ORIGINAL_CID)];

	it('hide posts only for the account that muted them', async () => {
		server.feed = feed();

		expect(await load(UID, [mute('cats')])).toEqual(['dogs']);
		expect(await load(OTHER_UID, [mute('dogs')])).toEqual(['cats']);
		expect(await load(OTHER_UID, [])).toEqual(['cats', 'dogs']);
	});

	it.each<TimelineParams>([
		{
			type: 'home',
			algorithm: 'reverse-chronological',
			showReplies: true,
			showReposts: true,
			showQuotes: true,
		},
		{ type: 'search', query: 'x', sort: 'top' },
		{ type: 'profile', actor: DID, tab: 'media' },
	])('hide posts in $type columns', async (timeline) => {
		server.feed = feed();
		expect(await load(UID, [mute('cats')], [], timeline)).toEqual(['dogs']);
	});

	it('bring posts back once they expire', async () => {
		server.feed = feed();

		const expiresAt = new Date(Date.now() - 1_000).toISOString();
		expect(await load(UID, [mute('cats', { expiresAt })])).toEqual(['cats', 'dogs']);
	});

	it('can leave out people that the account follows', async () => {
		const [followed, stranger] = feed();
		followed.post.author.viewer = { following: `at://${UID}/app.bsky.graph.follow/1` };
		server.feed = [followed, stranger];

		const words = ['cats', 'dogs'].map((value) => mute(value, { actorTarget: 'exclude-following' }));
		expect(await load(UID, words)).toEqual(['cats']);
	});

	it("never hide the account's own posts", async () => {
		const [own, other] = feed();
		own.post.author.did = UID;
		server.feed = [own, other];

		expect(await load(UID, [mute('cats'), mute('dogs')])).toEqual(['cats']);
	});

	it('work next to keyword filters, which still cover every account and own posts', async () => {
		const filter: KeywordFilter = {
			id: '1',
			name: 'Filter',
			pref: PreferenceHide,
			match: 'dog',
			noFollows: false,
			expires: undefined,
			matchers: [['dog', false]],
		};

		const [cats, dogs] = feed();
		dogs.post.author.did = UID;
		server.feed = [cats, dogs];

		expect(await load(UID, [], [filter])).toEqual(['cats']);
		expect(await load(OTHER_UID, [], [filter])).toEqual(['cats']);
		expect(await load(UID, [mute('cats')], [filter])).toEqual([]);
	});
});

describe('bookmarks', () => {
	const bookmark = (post: object) => ({ subject: {}, createdAt: '2026-12-17T10:00:00.000Z', item: post });

	const view = (rkey: string, record?: object) => {
		const { post } = item(rkey, ORIGINAL_CID);
		return {
			$type: 'app.bsky.feed.defs#postView',
			...post,
			record: { ...(post.record as object), ...record },
		};
	};

	const load = async (tempMutes: Record<string, number> = {}) => {
		const page = await getTimeline({
			queryKey: getTimelineKey(UID, { type: 'bookmarks' }),
			signal: new AbortController().signal,
			pageParam: undefined,
			direction: 'forward',
			meta: {
				moderation: createModerationOptions(
					UID,
					undefined,
					{ keywords: [], hideReposts: [], tempMutes },
					() => undefined,
				),
			},
		} as any);

		return page.slices.map((slice) => slice.items.map((item) => item.post.record.value.text));
	};

	it('stay in the order they were saved, even when one replies to another', async () => {
		const parent = view('parent');
		const ref = { uri: parent.uri, cid: parent.cid };

		server.bookmarks = [
			bookmark(parent),
			bookmark(view('other')),
			bookmark(view('reply', { reply: { root: ref, parent: ref } })),
		];

		expect(await load()).toEqual([['parent'], ['other'], ['reply']]);
	});

	it('leave out posts that were deleted or are blocked', async () => {
		const uri = `at://${DID}/app.bsky.feed.post/gone`;

		server.bookmarks = [
			bookmark({ $type: 'app.bsky.feed.defs#notFoundPost', uri, notFound: true }),
			bookmark({ $type: 'app.bsky.feed.defs#blockedPost', uri, blocked: true, author: { did: DID } }),
			bookmark(view('kept')),
		];

		expect(await load()).toEqual([['kept']]);
	});

	it('leave out silenced users', async () => {
		server.bookmarks = [bookmark(view('silenced'))];

		expect(await load({ [DID]: Date.now() + 60_000 })).toEqual([]);
	});
});

describe('post type filter and grid view', () => {
	const images = { $type: 'app.bsky.embed.images#view', images: [{ thumb: 't', fullsize: 'f', alt: '' }] };
	const video = { $type: 'app.bsky.embed.video#view', cid: 'c', playlist: 'p' };
	const link = {
		$type: 'app.bsky.embed.external#view',
		external: { uri: 'https://example.com/article', title: 'Article', description: '' },
	};
	const quote = {
		$type: 'app.bsky.embed.record#view',
		record: { $type: 'app.bsky.embed.record#viewNotFound', uri: `at://${DID}/app.bsky.feed.post/gone` },
	};
	const quoteWithImages = { $type: 'app.bsky.embed.recordWithMedia#view', record: quote, media: images };

	const post = (rkey: string, embed?: object, record?: object) => {
		const x = item(rkey, ORIGINAL_CID);
		x.post.embed = embed as any;
		// The record has the embed too, as the view is made from it
		const recordEmbed = embed && { $type: (embed as { $type: string }).$type.replace('#view', '') };
		x.post.record = { ...x.post.record, embed: recordEmbed, ...record };
		return x;
	};

	const repost = (x: AppBskyFeedDefs.FeedViewPost): AppBskyFeedDefs.FeedViewPost => ({
		...x,
		reason: {
			$type: 'app.bsky.feed.defs#reasonRepost',
			by: { did: 'did:plc:bobbobbobbobbobbobbobbob', handle: 'bob.test' },
			indexedAt: '2026-12-16T11:00:00.000Z',
		},
	});

	const feed = (extra: object = {}) =>
		({
			type: 'feed',
			uri: `at://${DID}/app.bsky.feed.generator/cats`,
			showReplies: true,
			showReposts: true,
			showQuotes: true,
			...extra,
		}) as TimelineParams;

	const load = async (timeline: TimelineParams) => {
		const page = await getTimeline({
			queryKey: getTimelineKey(UID, timeline),
			signal: new AbortController().signal,
			pageParam: undefined,
			direction: 'forward',
			meta: undefined,
		} as any);

		return page.slices.flatMap((slice) => slice.items.map((x) => x.post.record.value.text));
	};

	const everything = () => [
		post('text'),
		post('photo', images),
		post('video', video),
		post('link', link),
		post('quote', quote),
		post('quote+photo', quoteWithImages),
	];

	it.each<[string, object, string[]]>([
		['nothing ticked', {}, ['text', 'photo', 'video', 'link', 'quote', 'quote+photo']],
		['photos', { postTypes: ['photo'] }, ['photo', 'quote+photo']],
		['videos and links', { postTypes: ['video', 'link'] }, ['video', 'link']],
		['quotes', { postTypes: ['quote'] }, ['quote', 'quote+photo']],
		['a grid', { grid: true }, ['photo', 'video', 'quote+photo']],
		['a grid of quotes', { grid: true, postTypes: ['quote'] }, ['quote+photo']],
	])('shows only what is asked for: %s', async (_, extra, expected) => {
		server.feed = everything();
		expect(await load(feed(extra))).toEqual(expected);
	});

	it('shows no quote while quotes are hidden, whatever is ticked', async () => {
		server.feed = everything();
		expect(await load(feed({ showQuotes: false, postTypes: ['photo', 'quote'] }))).toEqual(['photo']);
	});

	it('judges a repost by the post that was reposted', async () => {
		server.feed = [repost(post('reposted video', video)), repost(post('reposted text'))];
		expect(await load(feed({ postTypes: ['video'] }))).toEqual(['reposted video']);
	});

	it.each<TimelineParams>([
		{
			type: 'home',
			algorithm: 'reverse-chronological',
			showReplies: true,
			showReposts: true,
			showQuotes: true,
		},
		{ type: 'list', uri: `at://${DID}/app.bsky.graph.list/x`, showReplies: true, showQuotes: true },
		{ type: 'search', query: 'x', sort: 'top' },
		{ type: 'bookmarks' },
	])('can show a $type column as a grid', async (timeline) => {
		server.feed = everything();
		server.bookmarks = everything().map((x) => ({
			subject: {},
			createdAt: '2026-12-17T10:00:00.000Z',
			item: { $type: 'app.bsky.feed.defs#postView', ...x.post },
		}));

		expect(await load({ ...timeline, grid: true } as TimelineParams)).toEqual([
			'photo',
			'video',
			'quote+photo',
		]);
	});

	it('sends the same requests as before while the new settings are off', async () => {
		server.feed = everything();
		await load(feed());

		expect(server.requests).toEqual([
			[
				'app.bsky.feed.getFeed',
				{ feed: `at://${DID}/app.bsky.feed.generator/cats`, cursor: undefined, limit: 50 },
			],
		]);
	});

	describe('auto-loading', () => {
		const videos = feed({ postTypes: ['video'] });
		const grid = feed({ grid: true });

		const open = async (timeline: TimelineParams, posts: AppBskyFeedDefs.FeedViewPost[]) => {
			server.feed = posts;
			const page = await getTimeline({
				queryKey: getTimelineKey(UID, timeline),
				signal: new AbortController().signal,
				pageParam: undefined,
				direction: 'forward',
				meta: undefined,
			} as any);

			return { pages: [page], pageParams: [undefined] };
		};

		it('takes in only the new posts that the filter lets through', async () => {
			const data = await open(videos, [post('top', video)]);
			const change = await check(
				data,
				{ feed: [post('new text'), post('new video', video), post('top', video)] },
				videos,
			);

			expect(textsOf(change)).toEqual(['new video', 'top']);
		});

		it('takes in only posts with media in a grid', async () => {
			const data = await open(grid, [post('top', images)]);
			const change = await check(
				data,
				{ feed: [post('new link', link), post('new photo', images), post('top', images)] },
				grid,
			);

			expect(textsOf(change)).toEqual(['new photo', 'top']);
		});

		it('moves past new posts the filter hides, so they are not checked again', async () => {
			const data = await open(videos, [post('top', video)]);
			const change = await check(data, { feed: [post('new text'), post('top', video)] }, videos);

			expect(change.type).toBe('newer');
			expect(textsOf(change)).toEqual(['top']);
			expect(change.type !== 'none' && change.data.pages[0].topUri).toBe(post('new text').post.uri);
		});

		it('only takes posts above the known top post, even one the filter hides', async () => {
			const data = await open(videos, [post('top text'), post('old video', video)]);
			const change = await check(
				data,
				{ feed: [post('new text'), post('top text'), post('older video', video)] },
				videos,
			);

			expect(textsOf(change)).toEqual(['old video']);
		});
	});
});

describe('followed replies only', () => {
	const FOLLOWED = 'did:plc:followedfollowedfollowedf';
	const STRANGER = 'did:plc:strangerstrangerstrangers';

	const view = (rkey: string, did: string) => ({
		$type: 'app.bsky.feed.defs#postView' as const,
		uri: `at://${did}/app.bsky.feed.post/${rkey}`,
		cid: ORIGINAL_CID,
		author: {
			did: did as any,
			handle: 'someone.test',
			viewer: did === FOLLOWED ? { following: `at://${UID}/app.bsky.graph.follow/1` } : {},
		},
		record: { $type: 'app.bsky.feed.post', text: rkey, createdAt: '2026-12-16T10:00:00.000Z' },
		indexedAt: '2026-12-16T10:00:00.000Z',
	});

	const reply = (text: string, to: ReturnType<typeof view> | undefined, parentRef = to) => {
		const x = item(text, ORIGINAL_CID);
		const ref = { uri: parentRef!.uri, cid: ORIGINAL_CID };
		x.post.record = { ...x.post.record, reply: { root: ref, parent: ref } } as any;
		if (to) {
			x.reply = { root: to, parent: to } as any;
		}
		return x;
	};

	const load = async (timeline: TimelineParams) => {
		server.feed = [
			item('not a reply', ORIGINAL_CID),
			reply('to followed', view('a', FOLLOWED)),
			reply('to stranger', view('b', STRANGER)),
			reply('to self', view('c', UID)),
			reply('to a missing parent', undefined, view('d', FOLLOWED)),
		];

		const page = await getTimeline({
			queryKey: getTimelineKey(UID, timeline),
			signal: new AbortController().signal,
			pageParam: undefined,
			direction: 'forward',
			meta: undefined,
		} as any);

		return page.slices.flatMap((slice) => slice.items.map((x) => x.post.record.value.text));
	};

	it.each<TimelineParams>([
		{
			type: 'home',
			algorithm: 'reverse-chronological',
			showReplies: 'follows',
			showReposts: true,
			showQuotes: true,
		},
		{
			type: 'feed',
			uri: 'at://x/app.bsky.feed.generator/y',
			showReplies: 'follows',
			showReposts: true,
			showQuotes: true,
		},
		{ type: 'list', uri: 'at://x/app.bsky.graph.list/y', showReplies: 'follows', showQuotes: true },
	])('hide the same replies in $type columns', async (timeline) => {
		expect(await load(timeline)).toEqual(['not a reply', 'to followed', 'to self']);
	});
});
