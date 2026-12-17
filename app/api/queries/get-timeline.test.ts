import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AppBskyFeedDefs } from '@atcute/bluesky';

import { DEFAULT_MODERATION_LABELER } from '../globals/defaults';
import { createModerationOptions } from '../moderation/options';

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

const server = vi.hoisted(() => ({ feed: [] as object[] }));

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async () => ({
			rpc: {
				get: async () => ({
					ok: true,
					status: 200,
					data: { feed: server.feed, posts: server.feed.map((item: any) => item.post) },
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
