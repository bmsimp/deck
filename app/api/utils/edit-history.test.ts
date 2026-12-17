import { describe, expect, it } from 'vitest';

import type { AppBskyFeedDefs, AppBskyFeedPost, AppBskyRichtextFacet } from '@atcute/bluesky';

import { type EditHistoryVersion, buildEditHistory } from './edit-history';

const AUTHOR = 'did:plc:yfvwmnlztr4dwkb7hwz55r2g';
const URI = `at://${AUTHOR}/app.bsky.feed.post/3lbsazcqzdk2c`;
const CREATED = '2026-12-17T10:00:00.000Z';

const encoder = new TextEncoder();
const bytes = (text: string) => encoder.encode(text).length;

/** A link facet over the first `match` in `text`. */
const link = (text: string, match: string, uri: string): AppBskyRichtextFacet.Main => {
	const start = bytes(text.slice(0, text.indexOf(match)));

	return {
		index: { byteStart: start, byteEnd: start + bytes(match) },
		features: [{ $type: 'app.bsky.richtext.facet#link', uri: uri as `${string}:${string}` }],
	};
};

interface VersionInit {
	cid: string;
	text: string;
	editedAt?: string;
	facets?: AppBskyRichtextFacet.Main[];
	langs?: string[];
	embed?: AppBskyFeedPost.Main['embed'];
	counts?: Partial<Record<'likeCount' | 'repostCount' | 'quoteCount' | 'replyCount', number>>;
}

const version = (init: VersionInit): AppBskyFeedDefs.PostView => {
	return {
		$type: 'app.bsky.feed.defs#postView',
		uri: URI,
		cid: init.cid,
		author: { did: AUTHOR, handle: 'paul.bsky.social' },
		record: {
			$type: 'app.bsky.feed.post',
			text: init.text,
			facets: init.facets,
			langs: init.langs,
			embed: init.embed,
			createdAt: CREATED,
		},
		indexedAt: '2026-12-17T10:00:01.000Z',
		editedAt: init.editedAt,
		likeCount: 0,
		repostCount: 0,
		quoteCount: 0,
		replyCount: 0,
		...init.counts,
	} as AppBskyFeedDefs.PostView;
};

const images = (...alts: string[]): AppBskyFeedPost.Main['embed'] => {
	return {
		$type: 'app.bsky.embed.images',
		images: alts.map((alt) => ({
			alt,
			image: { $type: 'blob', ref: { $link: 'bafkreib' }, mimeType: 'image/jpeg', size: 1 },
		})),
	} as AppBskyFeedPost.Main['embed'];
};

/** The version's text with added parts in {braces} and removed parts in [brackets], and links as <text|uri>. */
const render = (entry: EditHistoryVersion) => {
	return entry.segments
		.map(({ text, feature, added, removed }) => {
			let out = feature?.$type === 'app.bsky.richtext.facet#link' ? `<${text}|${feature.uri}>` : text;

			if (added) {
				out = `{${out}}`;
			}
			if (removed) {
				out = `[${out}]`;
			}

			return out;
		})
		.join('');
};

describe('buildEditHistory', () => {
	it('labels two versions, newest first, with the time of each', () => {
		const history = buildEditHistory([
			version({ cid: 'b', text: 'hello world', editedAt: '2026-12-17T10:03:00.000Z' }),
			version({ cid: 'a', text: 'hello wrld' }),
		]);

		expect(history.map((v) => [v.cid, v.label, v.time])).toEqual([
			['b', 'Edited', '2026-12-17T10:03:00.000Z'],
			['a', 'Original', '2026-12-17T10:00:01.000Z'],
		]);
		expect(history.map(render)).toEqual(['hello {world}', 'hello [wrld]']);
	});

	it('labels the versions between the newest and the original as previous edits', () => {
		const history = buildEditHistory([
			version({ cid: 'c', text: 'one two three', editedAt: '2026-12-17T10:04:00.000Z' }),
			version({ cid: 'b', text: 'one three', editedAt: '2026-12-17T10:02:00.000Z' }),
			version({ cid: 'a', text: 'one three four' }),
		]);

		expect(history.map((v) => v.label)).toEqual(['Edited', 'Previous edit', 'Original']);
		// The middle version shows both what it added and what the next one removed
		expect(history.map(render)).toEqual(['one {two} three', 'one three', 'one three [four]']);
	});

	it('marks a word that one edit added and the next removed as both', () => {
		const history = buildEditHistory([
			version({ cid: 'c', text: 'a c', editedAt: '2026-12-17T10:04:00.000Z' }),
			version({ cid: 'b', text: 'a b c', editedAt: '2026-12-17T10:02:00.000Z' }),
			version({ cid: 'a', text: 'a c' }),
		]);

		expect(history.map(render)).toEqual(['a c', 'a [{b}] c', 'a c']);
	});

	it('labels a post that was never edited as the original', () => {
		const history = buildEditHistory([version({ cid: 'a', text: 'hi' })]);

		expect(history.map((v) => [v.label, render(v)])).toEqual([['Original', 'hi']]);
	});

	it('marks the same text either way when nothing in it changed', () => {
		const history = buildEditHistory([
			version({ cid: 'b', text: 'same', editedAt: '2026-12-17T10:03:00.000Z', langs: ['ja'] }),
			version({ cid: 'a', text: 'same', langs: ['en'] }),
		]);

		expect(history.map(render)).toEqual(['same', 'same']);
	});

	it('keeps links working where a change runs across them', () => {
		const older = 'read the docs today';
		const newer = 'read the new docs now';

		const history = buildEditHistory([
			version({
				cid: 'b',
				text: newer,
				facets: [link(newer, 'new docs', 'https://example.com/docs')],
				editedAt: '2026-12-17T10:03:00.000Z',
			}),
			version({ cid: 'a', text: older, facets: [link(older, 'docs today', 'https://example.com/docs')] }),
		]);

		expect(history.map(render)).toEqual([
			'read the {<new|https://example.com/docs>}< docs|https://example.com/docs> {now}',
			'read the <docs |https://example.com/docs>[<today|https://example.com/docs>]',
		]);

		// Each piece knows the whole link's text, which is what decides whether a link looks misleading
		expect(history[0].segments.filter((s) => s.feature).map((s) => [s.text, s.linkText])).toEqual([
			['new', 'new docs'],
			[' docs', 'new docs'],
		]);
	});

	it('works out offsets for text with emoji before a link', () => {
		const older = '🎉 see example.com';
		const newer = '🎉 go see example.com';

		const history = buildEditHistory([
			version({
				cid: 'b',
				text: newer,
				facets: [link(newer, 'example.com', 'https://example.com')],
				editedAt: '2026-12-17T10:03:00.000Z',
			}),
			version({ cid: 'a', text: older, facets: [link(older, 'example.com', 'https://example.com')] }),
		]);

		expect(history.map(render)).toEqual([
			'🎉 {go} see <example.com|https://example.com>',
			'🎉 see <example.com|https://example.com>',
		]);
	});

	it('notes a link whose target changed while its text stayed the same', () => {
		const text = 'my site: example.com';

		const history = buildEditHistory([
			version({
				cid: 'b',
				text,
				facets: [link(text, 'example.com', 'https://example.com/new')],
				editedAt: '2026-12-17T10:03:00.000Z',
			}),
			version({ cid: 'a', text, facets: [link(text, 'example.com', 'https://example.com/old')] }),
		]);

		expect(history.map(render)).toEqual([
			'my site: <example.com|https://example.com/new>',
			'my site: <example.com|https://example.com/old>',
		]);
		expect(history.map((v) => v.notes)).toEqual([
			['The link "example.com" now goes to https://example.com/new'],
			[],
		]);
	});

	it('notes a changed language on the newer version', () => {
		const history = buildEditHistory([
			version({ cid: 'b', text: 'hola', langs: ['es'], editedAt: '2026-12-17T10:03:00.000Z' }),
			version({ cid: 'a', text: 'hola', langs: ['en'] }),
		]);

		expect(history.map((v) => v.notes)).toEqual([['Language changed from English to Spanish'], []]);
	});

	it('notes a language that was added where there was none', () => {
		const history = buildEditHistory([
			version({ cid: 'b', text: 'hola', langs: ['es', 'en'], editedAt: '2026-12-17T10:03:00.000Z' }),
			version({ cid: 'a', text: 'hola' }),
		]);

		expect(history[0].notes).toEqual(['Language changed from none to Spanish, English']);
	});

	it('shows the alt text of images whose alt text changed, in each version', () => {
		const history = buildEditHistory([
			version({
				cid: 'b',
				text: 'pics',
				embed: images('a cat', 'a black dog'),
				editedAt: '2026-12-17T10:03:00.000Z',
			}),
			version({ cid: 'a', text: 'pics', embed: images('a cat', 'a dog') }),
		]);

		expect(history.map((v) => v.altTexts)).toEqual([
			[{ number: 2, alt: 'a black dog' }],
			[{ number: 2, alt: 'a dog' }],
		]);
	});

	it('shows no alt text when none of it changed', () => {
		const history = buildEditHistory([
			version({ cid: 'b', text: 'pics!', embed: images('a cat'), editedAt: '2026-12-17T10:03:00.000Z' }),
			version({ cid: 'a', text: 'pics', embed: images('a cat') }),
		]);

		expect(history.map((v) => v.altTexts)).toEqual([[], []]);
	});

	it("lists each version's own counts, leaving out the ones that are zero", () => {
		const history = buildEditHistory([
			version({
				cid: 'b',
				text: 'hi!',
				editedAt: '2026-12-17T10:03:00.000Z',
				counts: { likeCount: 3, replyCount: 1 },
			}),
			version({ cid: 'a', text: 'hi', counts: { likeCount: 12, repostCount: 2, quoteCount: 1 } }),
		]);

		expect(history.map((v) => v.counts)).toEqual([
			[
				{ kind: 'replies', count: 1 },
				{ kind: 'likes', count: 3 },
			],
			[
				{ kind: 'reposts', count: 2 },
				{ kind: 'quotes', count: 1 },
				{ kind: 'likes', count: 12 },
			],
		]);
	});
});
