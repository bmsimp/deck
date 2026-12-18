import { describe, expect, it } from 'vitest';

import type { Did } from '@atcute/lexicons';

import {
	LINK_FEED,
	LINK_FEED_LIKED_BY,
	LINK_LIST,
	LINK_POST,
	LINK_POST_LIKED_BY,
	LINK_PROFILE,
	LINK_PROFILE_FOLLOWERS,
	LINK_REPLY,
	LINK_STARTER_PACK,
	LINK_TAG,
	type Linking,
} from '~/com/components/Link';

import { type LinkColumnLoaders, hasLinkColumn, resolveLinkColumn } from './link-columns';

const uid = 'did:plc:viewer' as Did;
const alice = 'did:plc:alice' as Did;

const loaders: LinkColumnLoaders = {
	profile: async (_uid, actor) => ({ did: actor as Did, handle: 'alice.test' }),
	feed: async (_uid, uri) => ({ uri, name: 'Cats' }),
	list: async (_uid, uri) => ({ uri, name: 'Friends' }),
	starterPack: async () => ({ name: 'Cat people', list: 'at://did:plc:alice/app.bsky.graph.list/pack' }),
};

const failing = async (): Promise<never> => {
	throw new Error('network down');
};

describe('resolveLinkColumn', () => {
	it('turns a post link into a thread column', async () => {
		expect(await resolveLinkColumn(uid, { type: LINK_POST, actor: alice, rkey: '3abc' }, loaders)).toEqual({
			type: 'thread',
			uid,
			thread: { actor: alice, rkey: '3abc' },
		});
	});

	it('turns a hashtag link into a search column sorted by latest', async () => {
		expect(await resolveLinkColumn(uid, { type: LINK_TAG, tag: 'cats' }, loaders)).toEqual({
			type: 'search',
			uid,
			query: '#cats',
			sort: 'latest',
		});
	});

	it('turns a profile link into a profile column with the loaded handle', async () => {
		expect(await resolveLinkColumn(uid, { type: LINK_PROFILE, actor: alice }, loaders)).toEqual({
			type: 'profile',
			uid,
			profile: { did: alice, handle: 'alice.test' },
			tab: 'posts',
			tabVisible: true,
		});
	});

	it('turns a feed link into a feed column with the loaded name', async () => {
		expect(await resolveLinkColumn(uid, { type: LINK_FEED, actor: alice, rkey: 'cats' }, loaders)).toEqual({
			type: 'feed',
			uid,
			feed: { uri: 'at://did:plc:alice/app.bsky.feed.generator/cats', name: 'Cats' },
			showReplies: true,
			showReposts: true,
			showQuotes: true,
			infoVisible: true,
		});
	});

	it('turns a list link into a list column with the loaded name', async () => {
		expect(await resolveLinkColumn(uid, { type: LINK_LIST, actor: alice, rkey: 'friends' }, loaders)).toEqual(
			{
				type: 'list',
				uid,
				list: { uri: 'at://did:plc:alice/app.bsky.graph.list/friends', name: 'Friends' },
				showReplies: true,
				showQuotes: true,
				infoVisible: true,
			},
		);
	});

	it("turns a starter pack link into a column of the pack's list", async () => {
		expect(
			await resolveLinkColumn(uid, { type: LINK_STARTER_PACK, actor: alice, rkey: 'pack' }, loaders),
		).toEqual({
			type: 'list',
			uid,
			list: { uri: 'at://did:plc:alice/app.bsky.graph.list/pack', name: 'Cat people' },
			showReplies: true,
			showQuotes: true,
			infoVisible: true,
		});
	});

	it('has no column for a starter pack without a list', async () => {
		const noList = { ...loaders, starterPack: async () => ({ name: 'Cat people', list: undefined }) };

		expect(
			await resolveLinkColumn(uid, { type: LINK_STARTER_PACK, actor: alice, rkey: 'pack' }, noList),
		).toBeUndefined();
	});

	it.each<[string, Linking]>([
		['profile', { type: LINK_PROFILE, actor: alice }],
		['feed', { type: LINK_FEED, actor: alice, rkey: 'cats' }],
		['list', { type: LINK_LIST, actor: alice, rkey: 'friends' }],
		['starter pack', { type: LINK_STARTER_PACK, actor: alice, rkey: 'pack' }],
	])('has no column for a %s that fails to load', async (_name, to) => {
		const broken: LinkColumnLoaders = {
			profile: failing,
			feed: failing,
			list: failing,
			starterPack: failing,
		};

		expect(await resolveLinkColumn(uid, to, broken)).toBeUndefined();
	});

	it('has no column for link types without a column type', async () => {
		expect(
			await resolveLinkColumn(uid, { type: LINK_POST_LIKED_BY, actor: alice, rkey: '3abc' }, loaders),
		).toBe(undefined);
	});
});

describe('hasLinkColumn', () => {
	it.each<[string, Linking]>([
		['post', { type: LINK_POST, actor: alice, rkey: '3abc' }],
		['hashtag', { type: LINK_TAG, tag: 'cats' }],
		['profile', { type: LINK_PROFILE, actor: alice }],
		['feed', { type: LINK_FEED, actor: alice, rkey: 'cats' }],
		['list', { type: LINK_LIST, actor: alice, rkey: 'friends' }],
		['starter pack', { type: LINK_STARTER_PACK, actor: alice, rkey: 'pack' }],
	])('is true for a %s link', (_name, to) => {
		expect(hasLinkColumn(to)).toBe(true);
	});

	it.each<[string, Linking]>([
		['liked by', { type: LINK_POST_LIKED_BY, actor: alice, rkey: '3abc' }],
		['feed liked by', { type: LINK_FEED_LIKED_BY, actor: alice, rkey: 'cats' }],
		['followers', { type: LINK_PROFILE_FOLLOWERS, actor: alice }],
		['reply', { type: LINK_REPLY, actor: alice, rkey: '3abc' }],
	])('is false for a %s link', (_name, to) => {
		expect(hasLinkColumn(to)).toBe(false);
	});
});
