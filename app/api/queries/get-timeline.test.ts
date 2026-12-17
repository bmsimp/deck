import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AppBskyFeedDefs } from '@atcute/bluesky';

import { DEFAULT_MODERATION_LABELER } from '../globals/defaults';
import { type KeywordFilter, PreferenceHide } from '../moderation';
import { createModerationOptions } from '../moderation/options';
import { type MutedWord, parsePreferences } from '../preferences';

import {
	type TimelineParams,
	getTimeline,
	getTimelineKey,
	getTimelineLatest,
	getTimelineLatestKey,
	isTimelineStale,
} from './get-timeline';

const UID = 'did:plc:mememememememememememe';
const DID = 'did:plc:alicealicealicealicealic';

const ORIGINAL_CID = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const EDITED_CID = 'bafyreibbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

const server = vi.hoisted(() => ({ feed: [] as object[], bookmarks: [] as object[] }));

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async () => ({
			rpc: {
				get: async () => ({
					ok: true,
					status: 200,
					data: {
						feed: server.feed,
						posts: server.feed.map((item: any) => item.post),
						bookmarks: server.bookmarks,
					},
				}),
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

const fetchLatest = () => {
	return getTimelineLatest({
		queryKey: getTimelineLatestKey(UID, params),
		signal: new AbortController().signal,
		meta: undefined,
	} as any);
};

afterEach(() => {
	server.feed = [];
});

describe('isTimelineStale', () => {
	it('is false when the top post was only edited', async () => {
		server.feed = [item('3mabctop', ORIGINAL_CID)];
		const timeline = await fetchTimeline();

		server.feed = [item('3mabctop', EDITED_CID)];

		expect(isTimelineStale(timeline, await fetchLatest())).toBe(false);
	});

	it('is true when there is a newer post on top', async () => {
		server.feed = [item('3mabctop', ORIGINAL_CID)];
		const timeline = await fetchTimeline();

		server.feed = [item('3mabcnew', EDITED_CID), ...server.feed];

		expect(isTimelineStale(timeline, await fetchLatest())).toBe(true);
	});

	it('is false until both have loaded', async () => {
		expect(isTimelineStale(undefined, undefined)).toBe(false);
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
