import { describe, expect, it } from 'vitest';

import type { MutedWord } from '../preferences';

import { type MutedWordSubject, findMutedWord, isMutedWordExpired } from './muted-words';

const word = (value: string, extra?: Partial<MutedWord>): MutedWord => {
	return { id: value, value, targets: ['tag', 'content'], actorTarget: 'all', ...extra };
};

const post = (record: object, extra?: object): MutedWordSubject => {
	return {
		record: { $type: 'app.bsky.feed.post', createdAt: '2026-12-16T10:00:00.000Z', text: '', ...record },
		embed: undefined,
		following: false,
		...extra,
	} as MutedWordSubject;
};

const isMuted = (words: MutedWord[], subject: MutedWordSubject) => {
	return findMutedWord(words, subject) !== undefined;
};

const tagFacet = (...tags: string[]) => ({
	index: { byteStart: 0, byteEnd: 1 },
	features: [
		{ $type: 'app.bsky.richtext.facet#link', uri: 'https://example.com' },
		...tags.map((tag) => ({ $type: 'app.bsky.richtext.facet#tag', tag })),
	],
});

// The cases and their outcomes are the ones that Bluesky tests its own version with:
// https://github.com/bluesky-social/atproto/blob/main/packages/api/src/moderation/mutewords.test.ts
describe('text', () => {
	it.each([
		['改善希望です', '希', true],
		['Idk why ☠︎ but maybe', '☠︎', true],
		['hey', 'politics', false],
		['javascript', 'javascript', true],
		['This is a post about javascript', 'javascript', true],
		['Use your brain, Eric', 'ai', false],
		['Use your\n\tbrain, Eric', 'brain', true],
		['So happy :)', ':)', true],
		["We're federating, yay!", 'yay!', true],
		["We're federating, yay!", 'yay', true],
		["We're federating, y!ppee!!", 'y!ppee', true],
		["We're federating, y!ppee!!", 'y!ppee!', true],
		["Yay, Bluesky's mutewords work", "Bluesky's", true],
		["Yay, Bluesky's mutewords work", 'Bluesky', true],
		["Yay, Bluesky's mutewords work", 'bluesky', true],
		["Yay, Bluesky's mutewords work", 'blueskys', true],
		['Why so S@assy?', 'S@assy', true],
		['Why so S@assy?', 's@assy', true],
		['New York Times', 'new york times', true],
		['Idk maybe a bot !command', '!command', true],
		['Idk maybe a bot !command', 'command', true],
		['Idk maybe a bot command', '!command', false],
		['Tomatoes are fruits and/or vegetables', 'and/or', true],
		['Tomatoes are fruits and/or vegetables', 'Andor', false],
		["I'm super-bad", 'super-bad', true],
		["I'm super-bad", 'super', true],
		["I'm super-bad", 'bad', true],
		["I'm super-bad", 'super bad', true],
		["I'm super-bad", 'superbad', true],
		['Weird post with idk_what_this_would_be', 'idk what this would be', true],
		['Weird post with idk_what_this_would_be', 'idk what this would be for', false],
		['Weird post with idk_what_this_would_be', 'idk', true],
		['Weird post with idk_what_this_would_be', 'idkwhatthiswouldbe', true],
		['Post with context(iykyk)', 'context(iykyk)', true],
		['Post with context(iykyk)', 'context', true],
		['Post with context(iykyk)', 'iykyk', true],
		['Post with context(iykyk)', '(iykyk)', true],
		['Post with 🦋', '🦋', true],
		['I like turtles, or how I learned to stop worrying.', 'stop worrying', true],
		['I like turtles, or how I learned to stop worrying.', 'turtles, or how', true],
	])('%j with %j muted: %s', (text, value, expected) => {
		expect(isMuted([word(value)], post({ text }))).toBe(expected);
	});

	it('matches anywhere in languages written without spaces', () => {
		const text = '心配するのをやめてインターネットを愛するようになったのか';

		expect(isMuted([word('インターネット')], post({ text, langs: ['ja'] }))).toBe(true);
		expect(isMuted([word('インターネット')], post({ text, langs: ['en'] }))).toBe(false);
	});

	it('tells which word it was', () => {
		const words = [word('nope'), word('turtles'), word('like')];
		expect(findMutedWord(words, post({ text: 'I like turtles' }))).toBe(words[1]);
	});
});

describe('tags', () => {
	it.each([['tag'], ['content']])('are covered by a word that targets %s', (target) => {
		const words = [word('Spoilers', { targets: [target] })];

		expect(isMuted(words, post({ text: 'x', tags: ['spoilers'] }))).toBe(true);
		expect(isMuted(words, post({ text: 'x', facets: [tagFacet('other', 'SPOILERS')] }))).toBe(true);
		expect(isMuted(words, post({ text: 'x', facets: [tagFacet('other')] }))).toBe(false);
	});

	it('are all that a word for tags only covers', () => {
		expect(isMuted([word('spoilers', { targets: ['tag'] })], post({ text: 'spoilers' }))).toBe(false);
	});
});

describe('expiry', () => {
	const inAMinute = new Date(Date.now() + 60_000).toISOString();
	const aMinuteAgo = new Date(Date.now() - 60_000).toISOString();

	it('ends the mute', () => {
		const subject = post({ text: 'words' });

		expect(isMuted([word('words', { expiresAt: inAMinute })], subject)).toBe(true);
		expect(isMuted([word('words', { expiresAt: aMinuteAgo })], subject)).toBe(false);
		expect(isMuted([word('words', { expiresAt: aMinuteAgo }), word('words')], subject)).toBe(true);
	});

	it('is the same moment in any timezone', () => {
		expect(
			isMutedWordExpired(word('a', { expiresAt: '2026-12-17T12:00:00+02:00' }), Date.UTC(2026, 11, 17, 9)),
		).toBe(false);
		expect(
			isMutedWordExpired(word('a', { expiresAt: '2026-12-17T12:00:00+02:00' }), Date.UTC(2026, 11, 17, 11)),
		).toBe(true);
		expect(isMutedWordExpired(word('a'))).toBe(false);
	});
});

describe('people you follow', () => {
	it('can be left out', () => {
		const words = [word('words', { actorTarget: 'exclude-following' })];

		expect(isMuted(words, post({ text: 'words' }, { following: false }))).toBe(true);
		expect(isMuted(words, post({ text: 'words' }, { following: true }))).toBe(false);
		expect(isMuted([word('words')], post({ text: 'words' }, { following: true }))).toBe(true);
	});

	it('are told apart from the people they quote', () => {
		const words = [word('words', { actorTarget: 'exclude-following' })];

		const quoting = (following: string | undefined) => ({
			$type: 'app.bsky.embed.record#view',
			record: {
				$type: 'app.bsky.embed.record#viewRecord',
				author: { did: 'did:plc:quoted', handle: 'quoted.test', viewer: { following } },
				value: { $type: 'app.bsky.feed.post', text: 'words' },
			},
		});

		expect(isMuted(words, post({}, { following: true, embed: quoting(undefined) }))).toBe(true);
		expect(isMuted(words, post({}, { following: false, embed: quoting('at://follow') }))).toBe(false);
	});
});

describe('embeds', () => {
	const alts = (type: string, itemType?: string) => (alt: string) => ({
		$type: type,
		[type.includes('gallery') ? 'items' : 'images']: [
			{ alt: 'fine' },
			{ alt, ...(itemType && { $type: itemType }) },
		],
	});

	const link = (type: string) => (title: string) => ({
		$type: type,
		external: { uri: 'https://example.com', title: 'fine', description: title },
	});

	const images = alts('app.bsky.embed.images');
	const imagesView = alts('app.bsky.embed.images#view');
	const gallery = alts('app.bsky.embed.gallery', 'app.bsky.embed.gallery#image');
	const galleryView = alts('app.bsky.embed.gallery#view', 'app.bsky.embed.gallery#viewImage');
	const external = link('app.bsky.embed.external');
	const externalView = link('app.bsky.embed.external#view');

	const quoteView = (value: object) => ({
		$type: 'app.bsky.embed.record#view',
		record: {
			$type: 'app.bsky.embed.record#viewRecord',
			author: { did: 'did:plc:quoted', handle: 'quoted.test' },
			value: { $type: 'app.bsky.feed.post', text: '', ...value },
		},
	});

	const withMedia = (media: object) => ({ $type: 'app.bsky.embed.recordWithMedia', record: {}, media });
	const withMediaView = (media: object, value: object = {}) => ({
		$type: 'app.bsky.embed.recordWithMedia#view',
		record: quoteView(value),
		media,
	});

	type Case = [name: string, build: (text: string) => MutedWordSubject];

	it.each<Case>([
		['images', (text) => post({ embed: images(text) })],
		['a gallery', (text) => post({ embed: gallery(text) })],
		['a link card', (text) => post({}, { embed: externalView(text) })],
		['a quoted post', (text) => post({}, { embed: quoteView({ text }) })],
		['tags of a quoted post', (text) => post({}, { embed: quoteView({ tags: text.split(' ') }) })],
		['images of a quoted post', (text) => post({}, { embed: quoteView({ embed: images(text) }) })],
		['a gallery of a quoted post', (text) => post({}, { embed: quoteView({ embed: gallery(text) }) })],
		['a link card of a quoted post', (text) => post({}, { embed: quoteView({ embed: external(text) }) })],
		[
			'images of a quoted post that quotes',
			(text) => post({}, { embed: quoteView({ embed: withMedia(images(text)) }) }),
		],
		[
			'a gallery of a quoted post that quotes',
			(text) => post({}, { embed: quoteView({ embed: withMedia(gallery(text)) }) }),
		],
		[
			'a link card of a quoted post that quotes',
			(text) => post({}, { embed: quoteView({ embed: withMedia(external(text)) }) }),
		],
		['a quoted post next to media', (text) => post({}, { embed: withMediaView({}, { text }) })],
		['images next to a quote', (text) => post({}, { embed: withMediaView(imagesView(text)) })],
		['a gallery next to a quote', (text) => post({}, { embed: withMediaView(galleryView(text)) })],
		['a link card next to a quote', (text) => post({}, { embed: withMediaView(externalView(text)) })],
	])('covers %s', (_name, build) => {
		expect(isMuted([word('badword')], build('a badword here'))).toBe(true);
		expect(isMuted([word('badword')], build('nothing here'))).toBe(false);
	});

	it('does not trip over content it does not know', () => {
		const words = [word('badword')];

		expect(isMuted(words, post({ text: undefined, facets: [{}], embed: { $type: 'com.example' } }))).toBe(
			false,
		);
		expect(isMuted(words, post({}, { embed: { $type: 'com.example#view' } }))).toBe(false);
		expect(isMuted(words, post({}, { embed: quoteView({ text: undefined, embed: {} }) }))).toBe(false);
		expect(
			isMuted(words, post({}, { embed: { $type: 'app.bsky.embed.record#view', record: { $type: 'x' } } })),
		).toBe(false);
	});
});
