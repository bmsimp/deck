import { describe, expect, it } from 'vitest';

import {
	blockedLabel,
	detachedLabel,
	listByline,
	nestedQuoteLabel,
	notFoundLabel,
	starterPackJoined,
} from './record-labels';

// Wording decided in the resolution of bmsimp/deck#132 (variant D).

describe('notFoundLabel', () => {
	it('says a deleted post, feed or list was deleted', () => {
		expect(notFoundLabel('at://did:plc:a/app.bsky.feed.post/1')).toBe('This post was deleted');
		expect(notFoundLabel('at://did:plc:a/app.bsky.feed.generator/1')).toBe('This feed was deleted');
		expect(notFoundLabel('at://did:plc:a/app.bsky.graph.list/1')).toBe('This list was deleted');
	});

	it('names starter packs, and calls anything else a record', () => {
		expect(notFoundLabel('at://did:plc:a/app.bsky.graph.starterpack/1')).toBe('This starter pack was deleted');
		expect(notFoundLabel('at://did:plc:a/com.example.thing/1')).toBe('This record was deleted');
	});

	it('assumes a post when there is no URI, as for a thread', () => {
		expect(notFoundLabel(undefined)).toBe('This post was deleted');
	});
});

describe('detachedLabel', () => {
	it('says the author removed the quote', () => {
		expect(detachedLabel('at://did:plc:them/app.bsky.feed.post/1', 'did:plc:me')).toBe(
			'The author removed this quote',
		);
	});

	it('says you removed it when the quoted post is the column account’s', () => {
		expect(detachedLabel('at://did:plc:me/app.bsky.feed.post/1', 'did:plc:me')).toBe('You removed this quote');
	});
});

describe('blockedLabel', () => {
	it('says when the post is from an account you block', () => {
		expect(blockedLabel({ blocking: 'at://did:plc:me/app.bsky.graph.block/1' })).toBe(
			'Post from an account you blocked',
		);
	});

	it('says it is a block, not just unavailable, when they block you', () => {
		expect(blockedLabel({ blockedBy: true })).toBe('Post from an account that blocked you');
		expect(blockedLabel(undefined)).toBe('Post from an account that blocked you');
	});
});

describe('nestedQuoteLabel', () => {
	it('names who the quoted post quotes', () => {
		expect(
			nestedQuoteLabel({
				$type: 'app.bsky.embed.record#viewRecord',
				author: { handle: 'alice.test' },
			} as any),
		).toBe('Quoting @alice.test');
	});

	it('says "a post" when the nested record is not a visible post', () => {
		expect(nestedQuoteLabel({ $type: 'app.bsky.embed.record#viewNotFound' } as any)).toBe('Quoting a post');
		expect(nestedQuoteLabel({ $type: 'app.bsky.feed.defs#generatorView' } as any)).toBe('Quoting a post');
	});
});

describe('listByline', () => {
	it('says list or moderation list in the wide layout', () => {
		expect(listByline('app.bsky.graph.defs#curatelist', 'alice.test', 'wide')).toBe('List by @alice.test');
		expect(listByline('app.bsky.graph.defs#modlist', 'alice.test', 'wide')).toBe(
			'Moderation list by @alice.test',
		);
	});

	it('names the list’s purpose in the compact layout', () => {
		expect(listByline('app.bsky.graph.defs#curatelist', 'alice.test', 'compact')).toBe(
			'Curation list by @alice.test',
		);
		expect(listByline('app.bsky.graph.defs#modlist', 'alice.test', 'compact')).toBe(
			'Moderation list by @alice.test',
		);
	});
});

describe('starterPackJoined', () => {
	it('shows nothing under 50 people', () => {
		expect(starterPackJoined(49)).toBeUndefined();
		expect(starterPackJoined(undefined)).toBeUndefined();
	});

	it('shows the count from 50 people, long in the wide layout and short in the compact one', () => {
		expect(starterPackJoined(50)).toEqual({ wide: '50 people have joined', compact: '50 joined' });
		expect(starterPackJoined(12345)).toEqual({ wide: '12,345 people have joined', compact: '12,345 joined' });
	});
});
