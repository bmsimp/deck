import { describe, expect, it } from 'vitest';

import type { AppBskyFeedDefs } from '@atcute/bluesky';

import { createTimelineSlices } from './timeline';

const UID = 'did:plc:mememememememememememe';
const DID = 'did:plc:alicealicealicealicealic';

type PostView = AppBskyFeedDefs.PostView;

const ORIGINAL_CID = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const EDITED_CID = 'bafyreibbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const REPLY_CID = 'bafyreiccccccccccccccccccccccccccccccccccccccccccccccccccccc';

const view = (rkey: string, cid: string): PostView => {
	return {
		$type: 'app.bsky.feed.defs#postView',
		uri: `at://${DID}/app.bsky.feed.post/${rkey}`,
		cid,
		author: { did: DID, handle: 'alice.test' },
		record: { $type: 'app.bsky.feed.post', text: rkey, createdAt: '2026-12-16T10:00:00.000Z' },
		indexedAt: '2026-12-16T10:00:00.000Z',
	} as PostView;
};

const replyTo = (parent: PostView, rkey: string): AppBskyFeedDefs.FeedViewPost => {
	return {
		post: view(rkey, REPLY_CID),
		reply: { root: parent, parent } as AppBskyFeedDefs.ReplyRef,
	};
};

const shownThreads = (feed: AppBskyFeedDefs.FeedViewPost[]) => {
	return createTimelineSlices(UID, feed).map((slice) => slice.items.map((item) => item.post.uri));
};

describe('createTimelineSlices with an edited parent', () => {
	it('keeps a reply that still refers to the original version under its parent', () => {
		const parent = view('3mabcnext', EDITED_CID);
		const reply = replyTo(view('3mabcnext', ORIGINAL_CID), '3mabcnextreply');

		expect(shownThreads([reply, { post: parent }])).toEqual([[parent.uri, reply.post.uri]]);
	});

	it('puts the parent above a reply that came later in the feed', () => {
		const parent = view('3mabcfirst', EDITED_CID);
		const reply = replyTo(view('3mabcfirst', ORIGINAL_CID), '3mabcfirstreply');

		expect(shownThreads([{ post: parent }, reply])).toEqual([[parent.uri, reply.post.uri]]);
	});
});
