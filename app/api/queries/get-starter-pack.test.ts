import { beforeEach, expect, it, vi } from 'vitest';

import type { AppBskyGraphDefs } from '@atcute/bluesky';
import { QueryClient } from '@mary/solid-query';

import { getProfileStarterPacks, getProfileStarterPacksKey } from './get-profile-starter-packs';
import { getStarterPack, getStarterPackKey } from './get-starter-pack';

const UID = 'did:plc:mememememememememememe';
const PACK_URI = 'at://did:plc:creator/app.bsky.graph.starterpack/pack';
const LIST_URI = 'at://did:plc:creator/app.bsky.graph.list/people';

const server = vi.hoisted(() => ({ calls: [] as unknown[], data: {} as unknown }));

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async (uid: string) => ({
			rpc: {
				get: async (name: string, { params }: { params: object }) => {
					server.calls.push([uid, name, params]);
					return { ok: true, status: 200, headers: new Headers(), data: server.data };
				},
			},
		}),
	},
}));

const base = {
	uri: PACK_URI,
	cid: 'bafypack',
	creator: { did: 'did:plc:creator', handle: 'creator.test' },
	indexedAt: '2026-12-17T00:00:00.000Z',
	record: {
		$type: 'app.bsky.graph.starterpack',
		name: 'Birders',
		description: 'People who like birds',
		list: LIST_URI,
		createdAt: '2026-12-17T00:00:00.000Z',
	},
} satisfies AppBskyGraphDefs.StarterPackViewBasic;

const load = () => {
	return new QueryClient().fetchQuery({
		queryKey: getStarterPackKey(UID, PACK_URI),
		queryFn: getStarterPack,
	});
};

beforeEach(() => {
	server.calls = [];
});

it('loads a pack with its people and feeds', async () => {
	const creator = base.creator;

	server.data = {
		starterPack: {
			...base,
			list: {
				uri: LIST_URI,
				cid: 'bafylist',
				name: 'Birders',
				purpose: 'app.bsky.graph.defs#referencelist',
				listItemCount: 137,
			},
			feeds: [
				{
					uri: 'at://did:plc:creator/app.bsky.feed.generator/birds',
					cid: 'bafyfeed',
					did: 'did:web:feeds.test',
					creator,
					displayName: 'Birds',
					indexedAt: base.indexedAt,
				},
			],
		} satisfies AppBskyGraphDefs.StarterPackView,
	};

	const pack = await load();

	expect(pack).toMatchObject({
		uri: PACK_URI,
		cid: 'bafypack',
		name: 'Birders',
		description: 'People who like birds',
		peopleCount: 137,
		list: LIST_URI,
	});
	expect(pack.creator.handle.value).toBe('creator.test');
	expect(pack.feeds.map((feed) => feed.name.value)).toEqual(['Birds']);
	expect(server.calls).toEqual([[UID, 'app.bsky.graph.getStarterPack', { starterPack: PACK_URI }]]);
});

it('has no list when Bluesky leaves it out, even though the record names one', async () => {
	server.data = { starterPack: base };

	const pack = await load();

	expect(pack.name).toBe('Birders');
	expect(pack.list).toBeUndefined();
	expect(pack.peopleCount).toBeUndefined();
	expect(pack.feeds).toEqual([]);
});

it("lists someone's packs", async () => {
	server.data = { cursor: 'next', starterPacks: [{ ...base, listItemCount: 12 }, base] };

	const page = await new QueryClient().fetchQuery({
		queryKey: getProfileStarterPacksKey(UID, 'did:plc:creator'),
		queryFn: (ctx) => getProfileStarterPacks({ ...ctx, pageParam: undefined, direction: 'forward' }),
	});

	expect(page.cursor).toBe('next');
	expect(page.starterPacks.map((pack) => [pack.name, pack.peopleCount])).toEqual([
		['Birders', 12],
		['Birders', undefined],
	]);
});
