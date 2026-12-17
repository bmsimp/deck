import { beforeEach, expect, it, vi } from 'vitest';

import { getSavedFeeds, getSavedFeedsKey } from './get-saved-feeds';

const UID = 'did:plc:mememememememememememe';
const CREATOR = 'did:plc:creatorcreatorcreatorcr';

const CATS = `at://${CREATOR}/app.bsky.feed.generator/cats`;
const DOGS = `at://${CREATOR}/app.bsky.feed.generator/dogs`;
const GONE = `at://${CREATOR}/app.bsky.feed.generator/gone`;
const FRIENDS = `at://${CREATOR}/app.bsky.graph.list/3kfriends`;
const BLOCKED = `at://${CREATOR}/app.bsky.graph.list/3kblocked`;
const DELETED = `at://${CREATOR}/app.bsky.graph.list/3kdeleted`;

const server = vi.hoisted(() => ({
	calls: [] as unknown[],
	preferences: [] as unknown[],
	fail: false,
}));

const creator = { did: CREATOR, handle: 'creator.test' };

const feeds: Record<string, unknown> = {
	[CATS]: { uri: CATS, cid: 'x', did: CREATOR, creator, displayName: 'Cats', avatar: 'https://cdn/cats' },
	[DOGS]: { uri: DOGS, cid: 'x', did: CREATOR, creator, displayName: 'Dogs' },
};

const lists: Record<string, unknown> = {
	[FRIENDS]: { uri: FRIENDS, cid: 'x', creator, name: 'Friends', purpose: 'app.bsky.graph.defs#curatelist' },
	[BLOCKED]: { uri: BLOCKED, cid: 'x', creator, name: 'Blocked', purpose: 'app.bsky.graph.defs#modlist' },
};

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async (uid: string) => ({
			rpc: {
				get: async (nsid: string, { params }: any) => {
					server.calls.push([uid, nsid, params]);

					const respond = (data: unknown) => ({ ok: true, status: 200, data });
					const fail = () => ({ ok: false, status: 400, data: { error: 'InvalidRequest' } });

					switch (nsid) {
						case 'app.bsky.actor.getPreferences':
							return server.fail ? fail() : respond({ preferences: server.preferences });
						case 'app.bsky.feed.getFeedGenerators':
							return respond({ feeds: params.feeds.map((uri: string) => feeds[uri]).filter(Boolean) });
						case 'app.bsky.graph.getList':
							return lists[params.list] ? respond({ list: lists[params.list], items: [] }) : fail();
					}

					throw new Error(`unexpected ${nsid}`);
				},
			},
		}),
	},
}));

const saved = (items: [type: string, value: string, pinned: boolean][]) => {
	server.preferences = [
		{ $type: 'app.bsky.actor.defs#adultContentPref', enabled: false },
		{
			$type: 'app.bsky.actor.defs#savedFeedsPrefV2',
			items: items.map(([type, value, pinned], idx) => ({ id: `${idx}`, type, value, pinned })),
		},
	];
};

const load = () => {
	return getSavedFeeds({ queryKey: getSavedFeedsKey(UID), signal: new AbortController().signal } as any);
};

beforeEach(() => {
	server.calls = [];
	server.fail = false;
});

it('splits pinned from saved, each in the order from Bluesky', async () => {
	saved([
		['feed', DOGS, false],
		['timeline', 'following', true],
		['list', FRIENDS, false],
		['feed', CATS, true],
	]);

	expect(await load()).toEqual({
		pinned: [
			{ type: 'timeline', name: 'Following' },
			{ type: 'feed', uri: CATS, name: 'Cats', avatar: 'https://cdn/cats', creator: 'creator.test' },
		],
		unpinned: [
			{ type: 'feed', uri: DOGS, name: 'Dogs', avatar: undefined, creator: 'creator.test' },
			{ type: 'list', uri: FRIENDS, name: 'Friends', avatar: undefined, creator: 'creator.test' },
		],
		failed: 0,
	});
});

it('reads the preferences of the given account, and only reads', async () => {
	saved([['feed', CATS, true]]);
	await load();

	expect(server.calls).toEqual([
		[UID, 'app.bsky.actor.getPreferences', {}],
		[UID, 'app.bsky.feed.getFeedGenerators', { feeds: [CATS] }],
	]);
});

it('counts feeds and lists that cannot be loaded, and keeps the rest', async () => {
	saved([
		['feed', GONE, true],
		['feed', CATS, true],
		['list', DELETED, false],
		['list', FRIENDS, false],
	]);

	const data = await load();

	expect(data.pinned.map((row) => row.name)).toEqual(['Cats']);
	expect(data.unpinned.map((row) => row.name)).toEqual(['Friends']);
	expect(data.failed).toBe(2);
});

it('leaves out moderation lists without counting them', async () => {
	saved([
		['list', BLOCKED, true],
		['list', FRIENDS, true],
	]);

	expect(await load()).toMatchObject({ pinned: [{ name: 'Friends' }], unpinned: [], failed: 0 });
});

it('is empty when the account has no saved feeds', async () => {
	server.preferences = [];

	expect(await load()).toEqual({ pinned: [], unpinned: [], failed: 0 });
});

it('fails when the preferences cannot be read', async () => {
	server.fail = true;

	await expect(load()).rejects.toThrow();
});
