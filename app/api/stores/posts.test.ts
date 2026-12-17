import { describe, expect, it } from 'vitest';

import type { AppBskyFeedDefs } from '@atcute/bluesky';

import { mergePost } from './posts';

const UID = 'did:plc:mememememememememememe';
const DID = 'did:plc:alicealicealicealicealic';

const ORIGINAL_CID = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const EDITED_CID = 'bafyreibbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

const view = (text: string, extra?: Partial<AppBskyFeedDefs.PostView>): AppBskyFeedDefs.PostView => {
	return {
		uri: `at://${DID}/app.bsky.feed.post/3mabcpost`,
		cid: ORIGINAL_CID,
		author: { did: DID, handle: 'alice.test' },
		record: { $type: 'app.bsky.feed.post', text, createdAt: '2026-12-16T10:00:00.000Z' },
		indexedAt: '2026-12-16T10:00:00.000Z',
		...extra,
	};
};

describe('mergePost with an edited post', () => {
	it('shows the new text on the post that is already cached', () => {
		const post = mergePost(UID, view('helo'));

		const merged = mergePost(UID, view('hello', { cid: EDITED_CID }));

		expect(merged).toBe(post);
		expect(post.cid.value).toBe(EDITED_CID);
		expect(post.record.value.text).toBe('hello');
	});

	it('marks the cached post as edited', () => {
		const post = mergePost(UID, view('helo'));
		expect(post.editedAt.value).toBeUndefined();

		mergePost(UID, view('hello', { cid: EDITED_CID, editedAt: '2026-12-16T10:02:00.000Z' }));

		expect(post.editedAt.value).toBe('2026-12-16T10:02:00.000Z');
	});

	it('marks a post that was edited before it was first seen', () => {
		const uri = `at://${DID}/app.bsky.feed.post/3mabcother` as const;
		const post = mergePost(UID, view('hello', { uri, editedAt: '2026-12-16T10:02:00.000Z' }));

		expect(post.editedAt.value).toBe('2026-12-16T10:02:00.000Z');
	});
});

describe('mergePost', () => {
	it('updates the quote count', () => {
		const post = mergePost(UID, view('hello', { quoteCount: 1 }));

		mergePost(UID, view('hello', { quoteCount: 4 }));

		expect(post.quoteCount.value).toBe(4);
	});

	it('updates whether the account bookmarked the post', () => {
		const post = mergePost(UID, view('hello', { viewer: { bookmarked: true } }));
		mergePost(UID, view('hello', { viewer: { bookmarked: true } }));
		expect(post.viewer.bookmarked.value).toBe(true);

		mergePost(UID, view('hello', { viewer: { bookmarked: false } }));
		expect(post.viewer.bookmarked.value).toBe(false);
	});

	it('updates whether the post can be quoted', () => {
		const post = mergePost(UID, view('hello'));
		expect(post.viewer.embeddingDisabled.value).toBeUndefined();

		mergePost(UID, view('hello', { viewer: { embeddingDisabled: true } }));

		expect(post.viewer.embeddingDisabled.value).toBe(true);
	});
});
