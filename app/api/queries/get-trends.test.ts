import { beforeEach, expect, it, vi } from 'vitest';

import { getTrends, getTrendsKey } from './get-trends';

const UID = 'did:plc:mememememememememememe';
const TRENDING = 'did:plc:qrz3lhbyuxbeilrc6nekdqme';

const server = vi.hoisted(() => ({ calls: [] as unknown[], data: undefined as unknown }));

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async (uid: string) => ({
			rpc: {
				get: async (nsid: string, { params }: any) => {
					server.calls.push([uid, nsid, params]);
					return { ok: true, status: 200, data: server.data };
				},
			},
		}),
	},
}));

const load = () => {
	return getTrends({ queryKey: getTrendsKey(UID), signal: new AbortController().signal } as any);
};

const trend = {
	topic: '90799d4a9463',
	displayName: 'Cat show',
	description: 'The finals are tonight.',
	link: `/profile/${TRENDING}/feed/90799d4a9463`,
	startedAt: '2026-12-17T12:14:23.295592+00:00',
	postCount: 480,
	status: 'hot',
	category: 'culture',
	actors: [],
};

beforeEach(() => {
	server.calls = [];
});

it('lists trends with the feed that each one opens', async () => {
	server.data = { recIdStr: '2059834133595786600', trends: [trend] };

	expect(await load()).toEqual([
		{
			name: 'Cat show',
			description: 'The finals are tonight.',
			feed: { actor: TRENDING, rkey: '90799d4a9463' },
			startedAt: Date.parse('2026-12-17T12:14:23.295Z'),
			postCount: 480,
			hot: true,
			category: 'culture',
		},
	]);
	expect(server.calls).toEqual([[UID, 'app.bsky.unspecced.getTrends', { limit: 25 }]]);
});

it('lists a trend that only has a name and a feed', async () => {
	server.data = {
		trends: [
			{ displayName: 'Cat show', link: trend.link, postCount: 'many', startedAt: 'today', status: 'cooling' },
		],
	};

	expect(await load()).toEqual([
		{
			name: 'Cat show',
			description: undefined,
			feed: { actor: TRENDING, rkey: '90799d4a9463' },
			startedAt: undefined,
			postCount: undefined,
			hot: false,
			category: undefined,
		},
	]);
});

it.each([
	['nothing', null],
	['no name', { ...trend, displayName: undefined }],
	['no link', { ...trend, link: undefined }],
	['a link to something else', { ...trend, link: '/search?q=cats' }],
	['a link to another site', { ...trend, link: 'https://example.com/profile/did:plc:a/feed/b' }],
	['a feed of someone without a DID', { ...trend, link: '/profile/alice.test/feed/cats' }],
])('leaves out a trend that has %s', async (_, broken) => {
	server.data = { trends: [broken, trend] };

	expect((await load()).map(({ name }) => name)).toEqual(['Cat show']);
});

it('has nothing to list when there are no trends', async () => {
	server.data = { trends: [] };

	expect(await load()).toEqual([]);
});

it.each([
	['no response body', undefined],
	['no list of trends', { topics: [trend] }],
	['something else in place of the list', { trends: { '0': trend } }],
	['only trends it cannot show', { trends: [{ title: 'Cat show' }] }],
])('fails with a plain message on %s', async (_, data) => {
	server.data = data;

	await expect(load()).rejects.toThrow(`Bluesky sent trending topics in a format this app can't read`);
});
