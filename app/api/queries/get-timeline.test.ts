import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AppBskyFeedDefs } from '@atcute/bluesky';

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
			rpc: { get: async () => ({ ok: true, status: 200, data: { feed: server.feed } }) },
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
