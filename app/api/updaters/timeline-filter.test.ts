import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppBskyFeedPost } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';
import { type InfiniteData, QueryClient } from '@mary/solid-query';

import type { SignalizedTimelineItem } from '../models/timeline';
import { type TimelinePage, type TimelineParams, getTimelineKey } from '../queries/get-timeline';
import { mergePost } from '../stores/posts';

import { removeScopedMutedPosts } from './timeline-filter';

vi.mock('../globals/agent', () => ({ multiagent: {} }));
vi.mock('../globals/platform', () => ({ systemLanguages: ['en'] }));

const UID = 'did:plc:mememememememememememe';
const OTHER_UID = 'did:plc:otherotherotherotherothe';
const ALICE = 'did:plc:alicealicealicealicealic';
const BOB = 'did:plc:bobbobbobbobbobbobbobbob';
const CID = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

const home: TimelineParams = {
	type: 'home',
	algorithm: 'reverse-chronological',
	showReplies: true,
	showReposts: true,
	showQuotes: true,
};
const feed: TimelineParams = {
	type: 'feed',
	uri: 'at://did:plc:feed/app.bsky.feed.generator/x',
	showReplies: true,
	showReposts: true,
	showQuotes: true,
};
const list: TimelineParams = {
	type: 'list',
	uri: 'at://did:plc:list/app.bsky.graph.list/x',
	showReplies: true,
	showQuotes: true,
};
const profile: TimelineParams = { type: 'profile', actor: BOB, tab: 'posts' };
const search: TimelineParams = { type: 'search', query: 'hello', sort: 'latest' };
const bookmarks: TimelineParams = { type: 'bookmarks' };

const QUOTE_EMBED: AppBskyFeedPost.Main['embed'] = {
	$type: 'app.bsky.embed.record',
	record: { uri: `at://${BOB}/app.bsky.feed.post/quoted`, cid: CID },
};

interface Entry {
	name: string;
	author: Did;
	quote?: boolean;
	repostBy?: Did;
}

/** Alice's plain post, Alice's quote post, Bob's post reposted by Alice, and Alice's quote post reposted by Bob */
const ENTRIES: Entry[] = [
	{ name: 'alice-post', author: ALICE },
	{ name: 'alice-quote', author: ALICE, quote: true },
	{ name: 'bob-post-reposted-by-alice', author: BOB, repostBy: ALICE },
	{ name: 'alice-quote-reposted-by-bob', author: ALICE, quote: true, repostBy: BOB },
	{ name: 'bob-quote', author: BOB, quote: true },
];

const createItem = (uid: Did, entry: Entry): SignalizedTimelineItem => {
	const post = mergePost(uid, {
		uri: `at://${entry.author}/app.bsky.feed.post/${entry.name}`,
		cid: CID,
		author: { did: entry.author, handle: 'someone.test' },
		record: {
			$type: 'app.bsky.feed.post',
			text: 'hello',
			createdAt: '2026-12-16T10:00:00.000Z',
			embed: entry.quote ? QUOTE_EMBED : undefined,
		},
		indexedAt: '2026-12-16T10:00:00.000Z',
	});

	const reason: SignalizedTimelineItem['reason'] = entry.repostBy && {
		$type: 'app.bsky.feed.defs#reasonRepost',
		by: { did: entry.repostBy, handle: 'someone.test' },
		indexedAt: '2026-12-16T10:00:00.000Z',
	};

	return { post, reason };
};

let client: QueryClient;

const openColumn = (uid: Did, params: TimelineParams) => {
	client.setQueryData<InfiniteData<TimelinePage>>(getTimelineKey(uid, params), {
		pages: [
			{
				cursor: undefined,
				topUri: undefined,
				slices: ENTRIES.map((entry) => ({ items: [createItem(uid, entry)] })),
			},
		],
		pageParams: [undefined],
	});
};

const getColumn = (uid: Did, params: TimelineParams) => {
	const data = client.getQueryData<InfiniteData<TimelinePage>>(getTimelineKey(uid, params));

	return data?.pages.flatMap((page) =>
		page.slices.flatMap((slice) => slice.items.map((x) => x.post.uri.split('/').pop())),
	);
};

const ALL = ENTRIES.map((entry) => entry.name);

beforeEach(() => {
	client = new QueryClient();
});

describe('removeScopedMutedPosts', () => {
	it.each([home, feed, list])('drops only the reposts in a $type column for a reposts mute', (params) => {
		openColumn(UID, params);

		removeScopedMutedPosts(client, UID, ALICE, 'reposts');

		expect(getColumn(UID, params)).toEqual([
			'alice-post',
			'alice-quote',
			'alice-quote-reposted-by-bob',
			'bob-quote',
		]);
	});

	it.each([home, feed, list])(
		'drops only their quote posts in a $type column for a quote posts mute',
		(params) => {
			openColumn(UID, params);

			removeScopedMutedPosts(client, UID, ALICE, 'quoteposts');

			expect(getColumn(UID, params)).toEqual(['alice-post', 'bob-post-reposted-by-alice', 'bob-quote']);
		},
	);

	it('drops both for a mute of both', () => {
		openColumn(UID, home);

		removeScopedMutedPosts(client, UID, ALICE, 'reposts+quoteposts');

		expect(getColumn(UID, home)).toEqual(['alice-post', 'bob-quote']);
	});

	it('keeps the other posts of a thread when one of them is a muted quote post', () => {
		const thread = ['alice-quote', 'bob-reply', 'alice-reply'].map((name, idx) =>
			createItem(UID, { name, author: idx === 1 ? BOB : ALICE, quote: idx === 0 }),
		);
		client.setQueryData<InfiniteData<TimelinePage>>(getTimelineKey(UID, home), {
			pages: [{ cursor: undefined, topUri: undefined, slices: [{ items: thread }] }],
			pageParams: [undefined],
		});

		removeScopedMutedPosts(client, UID, ALICE, 'quoteposts');

		expect(getColumn(UID, home)).toEqual(['bob-reply', 'alice-reply']);
	});

	it.each([profile, search, bookmarks])('leaves a $type column alone', (params) => {
		openColumn(UID, params);

		removeScopedMutedPosts(client, UID, ALICE, 'reposts+quoteposts');

		expect(getColumn(UID, params)).toEqual(ALL);
	});

	it("leaves another account's columns alone", () => {
		openColumn(OTHER_UID, home);

		removeScopedMutedPosts(client, UID, ALICE, 'reposts+quoteposts');

		expect(getColumn(OTHER_UID, home)).toEqual(ALL);
	});
});
