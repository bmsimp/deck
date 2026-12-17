import { beforeAll, describe, expect, it, vi } from 'vitest';

import type { SavedFeedInfo } from '~/api/queries/get-saved-feeds';

import type { DeckConfig, PaneConfig } from '~/desktop/globals/panes';

vi.mock('~/api/globals/agent', () => ({ multiagent: {} }));

let lib: typeof import('./saved-feeds');

beforeAll(async () => {
	lib = await import('./saved-feeds');
});

const ME = 'did:plc:mememememememememememe';
const ALT = 'did:plc:altaltaltaltaltaltaltal';

const CATS = 'at://did:plc:creatorcreatorcreatorcr/app.bsky.feed.generator/cats';
const FRIENDS = 'at://did:plc:creatorcreatorcreatorcr/app.bsky.graph.list/3kfriends';

const following: SavedFeedInfo = { type: 'timeline', name: 'Following' };
const cats: SavedFeedInfo = { type: 'feed', uri: CATS, name: 'Cats', avatar: undefined, creator: 'c.test' };
const friends: SavedFeedInfo = { type: 'list', uri: FRIENDS, name: 'Friends', avatar: undefined, creator: 'c.test' };

const deckOf = (...panes: Partial<PaneConfig>[]): DeckConfig => {
	return { id: 'deck', name: 'Deck', emoji: '', panes: panes as PaneConfig[] };
};

describe('isSavedFeedInDeck', () => {
	it('matches a feed or list column for the same account and address', () => {
		const deck = deckOf(
			{ type: 'feed', uid: ME, feed: { uri: CATS, name: 'Cats' } } as any,
			{ type: 'list', uid: ME, list: { uri: FRIENDS, name: 'Friends' } } as any,
		);

		expect(lib.isSavedFeedInDeck(deck, ME, cats)).toBe(true);
		expect(lib.isSavedFeedInDeck(deck, ME, friends)).toBe(true);
	});

	it("doesn't count the same feed in another account's column", () => {
		const deck = deckOf(
			{ type: 'feed', uid: ALT, feed: { uri: CATS, name: 'Cats' } } as any,
			{ type: 'home', uid: ALT } as any,
		);

		expect(lib.isSavedFeedInDeck(deck, ME, cats)).toBe(false);
		expect(lib.isSavedFeedInDeck(deck, ME, following)).toBe(false);
	});

	it('matches Following with any Home column for the account', () => {
		const deck = deckOf({ type: 'home', uid: ME, showReplies: false } as any);

		expect(lib.isSavedFeedInDeck(deck, ME, following)).toBe(true);
		expect(lib.isSavedFeedInDeck(deck, ME, cats)).toBe(false);
	});

	it("doesn't confuse a list with a feed of the same address", () => {
		const deck = deckOf({ type: 'feed', uid: ME, feed: { uri: FRIENDS, name: 'Friends' } } as any);

		expect(lib.isSavedFeedInDeck(deck, ME, friends)).toBe(false);
	});
});

describe('createSavedFeedPane', () => {
	it('makes Home, Feed and List columns with the usual starting settings', () => {
		expect(lib.createSavedFeedPane(following)).toEqual({
			type: 'home',
			showReplies: 'follows',
			showReposts: true,
			showQuotes: true,
		});

		expect(lib.createSavedFeedPane(cats)).toEqual({
			type: 'feed',
			feed: { uri: CATS, name: 'Cats' },
			showReplies: true,
			showReposts: true,
			showQuotes: true,
			infoVisible: true,
		});

		expect(lib.createSavedFeedPane(friends)).toEqual({
			type: 'list',
			list: { uri: FRIENDS, name: 'Friends' },
			showReplies: true,
			showQuotes: true,
			infoVisible: true,
		});
	});
});
