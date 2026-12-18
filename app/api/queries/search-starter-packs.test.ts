import { beforeEach, expect, it, vi } from 'vitest';

import { searchStarterPacks, searchStarterPacksKey } from './search-starter-packs';

const UID = 'did:plc:mememememememememememe';

const calls: { nsid: string; params: Record<string, unknown> }[] = [];

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async () => ({
			rpc: {
				get: async (nsid: string, { params }: { params: Record<string, unknown> }) => {
					calls.push({ nsid, params });

					return {
						ok: true,
						status: 200,
						data: {
							cursor: 'page-2',
							starterPacks: [
								{
									uri: 'at://did:plc:alice/app.bsky.graph.starterpack/3mabcdefghijk',
									cid: 'bafyreia',
									creator: { did: 'did:plc:alice', handle: 'alice.test' },
									record: {
										$type: 'app.bsky.graph.starterpack',
										name: 'Cat people',
										description: 'People who post cats',
										list: 'at://did:plc:alice/app.bsky.graph.list/3mabcdefghijl',
										createdAt: '2026-12-01T00:00:00.000Z',
									},
									list: {
										uri: 'at://did:plc:alice/app.bsky.graph.list/3mabcdefghijl',
										cid: 'bafyreib',
										name: 'Cat people',
										purpose: 'app.bsky.graph.defs#referencelist',
										listItemCount: 42,
									},
									indexedAt: '2026-12-01T00:00:00.000Z',
								},
								{
									uri: 'at://did:plc:bob/app.bsky.graph.starterpack/3mabcdefghijm',
									cid: 'bafyreic',
									creator: { did: 'did:plc:bob', handle: 'bob.test' },
									record: {
										$type: 'app.bsky.graph.starterpack',
										name: 'Dog people',
										list: 'at://did:plc:bob/app.bsky.graph.list/3mabcdefghijn',
										createdAt: '2026-12-01T00:00:00.000Z',
									},
									indexedAt: '2026-12-01T00:00:00.000Z',
								},
							],
						},
					};
				},
			},
		}),
	},
}));

beforeEach(() => {
	calls.length = 0;
});

const search = (query: string, pageParam: string | undefined) => {
	return searchStarterPacks({
		queryKey: searchStarterPacksKey(UID, query),
		signal: new AbortController().signal,
		pageParam: pageParam,
		meta: undefined,
	} as any);
};

it('asks Bluesky for starter packs matching the query, a page at a time', async () => {
	await search('cats', undefined);
	await search('cats', 'page-2');

	expect(calls).toEqual([
		{ nsid: 'app.bsky.graph.searchStarterPacksV2', params: { q: 'cats', limit: 30, cursor: undefined } },
		{ nsid: 'app.bsky.graph.searchStarterPacksV2', params: { q: 'cats', limit: 30, cursor: 'page-2' } },
	]);
});

it('gives each pack its name, creator, description and number of people, in the order returned', async () => {
	const page = await search('cats', undefined);

	expect(page.cursor).toBe('page-2');
	expect(
		page.starterPacks.map((pack) => ({
			name: pack.name,
			creator: pack.creator.handle.value,
			description: pack.description,
			peopleCount: pack.peopleCount,
		})),
	).toEqual([
		{ name: 'Cat people', creator: 'alice.test', description: 'People who post cats', peopleCount: 42 },
		{ name: 'Dog people', creator: 'bob.test', description: undefined, peopleCount: undefined },
	]);
});
