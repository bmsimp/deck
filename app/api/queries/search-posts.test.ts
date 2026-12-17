import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type SearchTimelineParams, getTimeline, getTimelineKey } from './get-timeline';

const UID = 'did:plc:mememememememememememe';
const V1 = 'app.bsky.feed.searchPosts';
const V2 = 'app.bsky.feed.searchPostsV2';

type Reply = { status: number; data: object };

const server = vi.hoisted(() => ({
	calls: [] as { nsid: string; params: Record<string, unknown> }[],
	replies: {} as Record<string, { status: number; data: object }>,
	rpc: undefined as object | undefined,
}));

vi.mock('../globals/agent', () => ({
	multiagent: { connect: async () => ({ rpc: server.rpc }) },
}));
vi.mock('../globals/platform', () => ({ systemLanguages: ['en'] }));

const found = (rkey: string, cursor?: string): Reply => ({
	status: 200,
	data: {
		cursor,
		posts: [
			{
				uri: `at://did:plc:alicealicealicealicealic/app.bsky.feed.post/${rkey}`,
				cid: 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
				author: { did: 'did:plc:alicealicealicealicealic', handle: 'alice.test' },
				record: { $type: 'app.bsky.feed.post', text: rkey, createdAt: '2026-12-16T10:00:00.000Z' },
				indexedAt: '2026-12-16T10:00:00.000Z',
			},
		],
	},
});

const failed = (status: number, error: string): Reply => ({ status, data: { error, message: error } });

const search = async (params: Partial<SearchTimelineParams> = {}, cursor?: string) => {
	return await getTimeline({
		queryKey: getTimelineKey(UID, { type: 'search', query: 'cats', sort: 'latest', ...params }),
		signal: new AbortController().signal,
		pageParam: cursor,
		direction: 'forward',
		meta: undefined,
	} as any);
};

const called = () => server.calls.map((call) => call.nsid);

beforeEach(() => {
	server.calls = [];
	server.replies = { [V1]: found('old'), [V2]: found('new') };
	server.rpc = {
		get: async (nsid: string, { params }: { params: Record<string, unknown> }) => {
			server.calls.push({ nsid, params: JSON.parse(JSON.stringify(params)) });

			const reply = server.replies[nsid];
			return { ok: reply.status === 200, headers: new Headers(), ...reply };
		},
	};
});

describe('post search', () => {
	it.each([
		['latest', 'recent'],
		['top', 'top'],
	] as const)('sorts by %s across all posts, not only recent ones', async (sort, sent) => {
		const page = await search({ sort });

		expect(page.topUri).toContain('/new');
		expect(server.calls).toEqual([
			{ nsid: V2, params: { query: 'cats', sort: sent, limit: 50, allTime: true } },
		]);
	});

	it('sends the filters that are set', async () => {
		await search({
			filters: {
				authors: ['alice.test', 'did:plc:bob'],
				mentions: ['carol.test'],
				domains: ['example.com'],
				languages: ['en', 'ja'],
				hasMedia: true,
				hasVideo: true,
				following: true,
			},
		});

		expect(server.calls[0].params).toEqual({
			query: 'cats',
			sort: 'recent',
			limit: 50,
			allTime: true,
			authors: ['alice.test', 'did:plc:bob'],
			mentions: ['carol.test'],
			domains: ['example.com'],
			languages: ['en', 'ja'],
			hasMedia: true,
			hasVideo: true,
			following: true,
		});
	});

	it('includes the whole of the first and last day, in local time', async () => {
		await search({ filters: { since: '2026-02-27', until: '2026-02-28' } });

		expect(server.calls[0].params).toMatchObject({
			since: new Date(2026, 1, 27).toISOString(),
			until: new Date(2026, 2, 1).toISOString(),
		});
	});
});

describe('post search on a server without searchPostsV2', () => {
	it.each([
		[501, 'MethodNotImplemented'],
		[404, 'XRPCNotSupported'],
		[403, 'ScopeMissingError'],
	])('uses the older search after a %i %s', async (status, error) => {
		server.replies[V2] = failed(status, error);

		const page = await search({
			filters: {
				authors: ['alice.test'],
				mentions: ['carol.test'],
				domains: ['example.com'],
				languages: ['en'],
				since: '2026-02-27',
				until: '2026-02-28',
			},
		});

		expect(page.topUri).toContain('/old');
		expect(server.calls[1]).toEqual({
			nsid: V1,
			params: {
				q: 'cats',
				sort: 'latest',
				limit: 50,
				author: 'alice.test',
				mentions: 'carol.test',
				domain: 'example.com',
				lang: 'en',
				since: new Date(2026, 1, 27).toISOString(),
				until: new Date(2026, 2, 1).toISOString(),
			},
		});
	});

	it('keeps using it for the next page, whose cursor only it understands', async () => {
		server.replies[V1] = found('old', 'old-cursor');
		server.replies[V2] = failed(501, 'MethodNotImplemented');

		const { cursor } = await search();
		await search({}, cursor);

		expect(called()).toEqual([V2, V1, V1]);
		expect(server.calls[2].params.cursor).toBe('old-cursor');
	});

	it.each([
		['media', { hasMedia: true }],
		['video', { hasVideo: true }],
		['people you follow', { following: true }],
		['more than one author', { authors: ['alice.test', 'bob.test'] }],
		['more than one language', { languages: ['en', 'ja'] }],
	] as const)('says so rather than ignoring a filter it lacks: %s', async (name, filters) => {
		server.replies[V2] = failed(501, 'MethodNotImplemented');

		await expect(search({ filters: filters as SearchTimelineParams['filters'] })).rejects.toThrow(name);
		expect(called()).not.toContain(V1);
	});

	it.each([
		[400, 'InvalidRequest'],
		[429, 'RateLimitExceeded'],
		[502, 'UpstreamFailure'],
	])('shows other errors as they are: %i %s', async (status, error) => {
		server.replies[V2] = failed(status, error);

		await expect(search()).rejects.toMatchObject({ status, error });
		expect(called()).toEqual([V2]);
	});
});
