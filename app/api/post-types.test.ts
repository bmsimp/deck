import { describe, expect, it } from 'vitest';

import type { AppBskyFeedDefs } from '@atcute/bluesky';

import { type PostType, getPostTypes, hasGridMedia, matchesPostTypes, resolvePostTypes } from './post-types';

type Embed = AppBskyFeedDefs.PostView['embed'];

const DID = 'did:plc:alicealicealicealicealic';
const author = { did: DID, handle: 'alice.test' };

const images = { $type: 'app.bsky.embed.images#view', images: [{ thumb: 't', fullsize: 'f', alt: '' }] };
const gallery = {
	$type: 'app.bsky.embed.gallery#view',
	items: [{ $type: 'app.bsky.embed.gallery#viewImage', thumbnail: 't', fullsize: 'f' }],
};
const video = { $type: 'app.bsky.embed.video#view', cid: 'c', playlist: 'p' };
const link = {
	$type: 'app.bsky.embed.external#view',
	external: { uri: 'https://example.com/article', title: 'Article', description: '' },
};
const gif = {
	$type: 'app.bsky.embed.external#view',
	external: {
		uri: 'https://media.tenor.com/abcdefAAAAC/cat.gif?hh=200&ww=300',
		title: 'cat',
		description: 'Alt: a cat',
	},
};

const record = (view: object) => ({ $type: 'app.bsky.embed.record#view', record: view });
const quote = record({
	$type: 'app.bsky.embed.record#viewRecord',
	uri: `at://${DID}/app.bsky.feed.post/quoted`,
	cid: 'c',
	author,
	value: {},
	indexedAt: '2026-12-16T10:00:00.000Z',
});
const withMedia = (media: object) => ({ $type: 'app.bsky.embed.recordWithMedia#view', record: quote, media });

const types = (embed: object | undefined) => [...getPostTypes(embed as Embed)].sort();

describe('getPostTypes', () => {
	it.each<[string, object | undefined, PostType[]]>([
		['text only', undefined, []],
		['images', images, ['photo']],
		['a gallery', gallery, ['photo']],
		['a GIF', gif, ['photo']],
		['a video', video, ['video']],
		['a link card', link, ['link']],
		['a quote', quote, ['quote']],
		['a quote with images', withMedia(images), ['photo', 'quote']],
		['a quote with a video', withMedia(video), ['quote', 'video']],
		['a quote with a GIF', withMedia(gif), ['photo', 'quote']],
		['a quote with a link', withMedia(link), ['link', 'quote']],
	])('%s', (_, embed, expected) => {
		expect(types(embed)).toEqual(expected);
	});

	it.each([
		'app.bsky.embed.record#viewNotFound',
		'app.bsky.embed.record#viewBlocked',
		'app.bsky.embed.record#viewDetached',
	])('counts a quote of a post that is gone (%s)', ($type) => {
		expect(types(record({ $type, uri: `at://${DID}/app.bsky.feed.post/gone` }))).toEqual(['quote']);
	});

	it.each([
		'app.bsky.feed.defs#generatorView',
		'app.bsky.graph.defs#listView',
		'app.bsky.graph.defs#starterPackViewBasic',
		'app.bsky.labeler.defs#labelerView',
	])('counts a shared %s as a link', ($type) => {
		expect(types(record({ $type, uri: `at://${DID}/x/y`, creator: author }))).toEqual(['link']);
	});
});

describe('matchesPostTypes', () => {
	it('lets everything through when nothing is ticked', () => {
		expect(matchesPostTypes(undefined as Embed, [])).toBe(true);
		expect(matchesPostTypes(link as Embed, [])).toBe(true);
	});

	it('lets a post through when it matches any ticked box', () => {
		expect(matchesPostTypes(video as Embed, ['photo', 'video'])).toBe(true);
		expect(matchesPostTypes(images as Embed, ['photo', 'video'])).toBe(true);
		expect(matchesPostTypes(link as Embed, ['photo', 'video'])).toBe(false);
		expect(matchesPostTypes(undefined as Embed, ['photo', 'video'])).toBe(false);
	});

	it('matches a quote with media under both', () => {
		expect(matchesPostTypes(withMedia(video) as Embed, ['quote'])).toBe(true);
		expect(matchesPostTypes(withMedia(video) as Embed, ['video'])).toBe(true);
		expect(matchesPostTypes(withMedia(video) as Embed, ['photo'])).toBe(false);
	});
});

describe('hasGridMedia', () => {
	it('is true for photos, videos and GIFs, with or without a quote', () => {
		expect([images, gallery, video, gif, withMedia(images)].map((e) => hasGridMedia(e as Embed))).toEqual([
			true,
			true,
			true,
			true,
			true,
		]);
	});

	it('is false for text, links and plain quotes', () => {
		expect([undefined, link, quote, withMedia(link)].map((e) => hasGridMedia(e as Embed))).toEqual([
			false,
			false,
			false,
			false,
		]);
	});
});

describe('resolvePostTypes', () => {
	it('is left out when nothing is ticked', () => {
		expect(resolvePostTypes(undefined, { grid: false, showQuotes: true })).toBeUndefined();
		expect(resolvePostTypes([], { grid: false, showQuotes: true })).toBeUndefined();
	});

	it('keeps one order, whatever order the boxes were ticked in', () => {
		expect(resolvePostTypes(['quote', 'photo'], { grid: false, showQuotes: true })).toEqual([
			'photo',
			'quote',
		]);
	});

	it('ignores Links in a grid, and Quotes while quotes are hidden', () => {
		expect(resolvePostTypes(['link', 'video'], { grid: true, showQuotes: true })).toEqual(['video']);
		expect(resolvePostTypes(['link'], { grid: true, showQuotes: true })).toBeUndefined();
		expect(resolvePostTypes(['quote', 'video'], { grid: false, showQuotes: false })).toEqual(['video']);
		expect(resolvePostTypes(['quote'], { grid: false, showQuotes: false })).toBeUndefined();
	});
});
