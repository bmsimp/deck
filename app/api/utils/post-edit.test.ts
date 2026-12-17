import { describe, expect, it, vi } from 'vitest';

import type { AppBskyFeedPost } from '@atcute/bluesky';

import type { Facet } from '../richtext/types';

import {
	EDIT_WINDOW_MS,
	applyPostEdit,
	describeEditProblem,
	formatEditTimeLeft,
	getEditTimeLeft,
	getEditableMedia,
	getPostEdit,
} from './post-edit';

// The composer's parser comes with the code that signs in, which these tests don't need.
vi.mock('../globals/agent', () => ({ multiagent: {} }));

type PostRecord = AppBskyFeedPost.Main;

const encoder = new TextEncoder();

/** The byte range of the first `needle` in `text` */
const bytes = (text: string, needle: string) => {
	const at = text.indexOf(needle);
	const start = encoder.encode(text.slice(0, at)).length;
	return { byteStart: start, byteEnd: start + encoder.encode(needle).length };
};

const tag = (text: string, needle: string): Facet => ({
	index: bytes(text, needle),
	features: [{ $type: 'app.bsky.richtext.facet#tag', tag: needle.slice(1) }],
});

const link = (text: string, needle: string, uri: string): Facet => ({
	index: bytes(text, needle),
	features: [{ $type: 'app.bsky.richtext.facet#link', uri: uri as any }],
});

const mention = (text: string, needle: string): Facet => ({
	index: bytes(text, needle),
	features: [{ $type: 'app.bsky.richtext.facet#mention', did: 'did:plc:bobbobbobbobbobbobbobbob' }],
});

const BLOB = {
	$type: 'blob',
	ref: { $link: 'bafkreibme22gw2h7y2h7tg2fhqotaqjucnbc24deqo72b6mkl2egezxhvy' },
	mimeType: 'image/jpeg',
	size: 1234,
} as any;

const post = (text: string, extra?: Partial<PostRecord>): PostRecord => ({
	$type: 'app.bsky.feed.post',
	text,
	createdAt: '2026-12-17T12:00:00.000Z',
	...extra,
});

const edit = (record: PostRecord, change: Partial<ReturnType<typeof getPostEdit>>) => {
	return applyPostEdit(record, { ...getPostEdit(record), ...change });
};

/** The record after an edit that's expected to be accepted */
const saved = (record: PostRecord, change: Partial<ReturnType<typeof getPostEdit>>) => {
	const result = edit(record, change);
	if (!result.ok) {
		throw new Error(`expected the edit to be accepted, got ${result.problem}`);
	}
	return result.record;
};

/** The text each facet covers */
const facetTexts = (record: PostRecord) => {
	const buf = encoder.encode(record.text);
	const decoder = new TextDecoder();
	return (record.facets ?? []).map((f) => decoder.decode(buf.slice(f.index.byteStart, f.index.byteEnd)));
};

describe('getEditTimeLeft', () => {
	const indexedAt = '2026-12-17T12:00:00.000Z';
	const start = new Date(indexedAt).getTime();

	it('counts five minutes from indexedAt', () => {
		expect(getEditTimeLeft({ indexedAt, editedAt: undefined }, start)).toBe(EDIT_WINDOW_MS);
		expect(getEditTimeLeft({ indexedAt, editedAt: undefined }, start + 60_000)).toBe(4 * 60_000);
	});

	it('is zero once the window has closed', () => {
		expect(getEditTimeLeft({ indexedAt, editedAt: undefined }, start + EDIT_WINDOW_MS)).toBe(0);
		expect(getEditTimeLeft({ indexedAt, editedAt: undefined }, start + EDIT_WINDOW_MS + 1)).toBe(0);
	});

	it('is zero for a post that was already edited', () => {
		expect(getEditTimeLeft({ indexedAt, editedAt: indexedAt }, start)).toBe(0);
	});

	it('formats as minutes and seconds', () => {
		expect(formatEditTimeLeft(EDIT_WINDOW_MS)).toBe('5:00');
		expect(formatEditTimeLeft(65_000)).toBe('1:05');
		expect(formatEditTimeLeft(400)).toBe('0:01');
	});
});

describe('applyPostEdit', () => {
	it('changes only the text, keeping everything else', () => {
		const original = post('hello world', {
			langs: ['en'],
			tags: ['hidden'],
			reply: {
				root: { uri: 'at://did:plc:a/app.bsky.feed.post/1' as any, cid: 'bafyroot' },
				parent: { uri: 'at://did:plc:a/app.bsky.feed.post/1' as any, cid: 'bafyroot' },
			},
		});

		const record = saved(original, { text: 'hello there world' });

		expect(record).toEqual({ ...original, text: 'hello there world' });
		// The original is left alone
		expect(original.text).toBe('hello world');
	});

	it('says when nothing changed', () => {
		const original = post('hello');
		expect(edit(original, {})).toEqual({ ok: false, problem: 'unchanged' });
		expect(describeEditProblem('unchanged')).toBeUndefined();
	});

	describe('facets', () => {
		const text = 'see #one and #two here';
		const original = post(text, { facets: [tag(text, '#one'), tag(text, '#two')] });

		it('moves facets after text added before them', () => {
			const record = saved(original, { text: 'please see #one and #two here' });
			expect(facetTexts(record)).toEqual(['#one', '#two']);
			expect(record.facets![0].features).toEqual(original.facets![0].features);
		});

		it('keeps facets before text added after them', () => {
			const record = saved(original, { text: 'see #one and #two here, ok' });
			expect(record.facets).toEqual(original.facets);
		});

		it('moves only the facets after text changed between them', () => {
			const record = saved(original, { text: 'see #one, and also #two here' });
			expect(record.facets![0]).toEqual(original.facets![0]);
			expect(facetTexts(record)).toEqual(['#one', '#two']);
		});

		it('refuses an edit inside a facet', () => {
			expect(edit(original, { text: 'see #onx and #two here' })).toEqual({ ok: false, problem: 'rich-text' });
			expect(edit(original, { text: 'see #ones and #two here' })).toEqual({ ok: false, problem: 'rich-text' });
		});

		it('refuses deleting a facet', () => {
			expect(edit(original, { text: 'see and #two here' })).toEqual({ ok: false, problem: 'rich-text' });
		});

		it('keeps a link whose text was shortened', () => {
			const text = 'read example.com/a-long-pa... now';
			const original = post(text, {
				facets: [link(text, 'example.com/a-long-pa...', 'https://example.com/a-long-path')],
			});

			const record = saved(original, { text: 'please read example.com/a-long-pa... now' });
			expect(facetTexts(record)).toEqual(['example.com/a-long-pa...']);
			expect(record.facets![0].features).toEqual(original.facets![0].features);
		});

		it('refuses a newly typed URL', () => {
			expect(edit(original, { text: text + ' https://example.com' })).toEqual({ ok: false, problem: 'rich-text' });
		});

		it('refuses a newly typed mention', () => {
			expect(edit(original, { text: text + ' @bob.bsky.social' })).toEqual({ ok: false, problem: 'rich-text' });
		});

		it('refuses a newly typed hashtag', () => {
			expect(edit(original, { text: text + ' #three' })).toEqual({ ok: false, problem: 'rich-text' });
		});

		it('refuses a newly typed markdown link', () => {
			expect(edit(original, { text: text + ' [a](https://example.com)' })).toEqual({
				ok: false,
				problem: 'rich-text',
			});
		});

		it('keeps a mention when text around it changes', () => {
			const text = 'hi @bob.bsky.social!';
			const original = post(text, { facets: [mention(text, '@bob.bsky.social')] });

			const record = saved(original, { text: 'hello @bob.bsky.social, how are you?' });
			expect(facetTexts(record)).toEqual(['@bob.bsky.social']);
		});

		it('keeps the facets in the order the record had them', () => {
			const original = post(text, { facets: [tag(text, '#two'), tag(text, '#one')] });

			const record = saved(original, { text: 'so, see #one or #two here' });
			expect(facetTexts(record)).toEqual(['#two', '#one']);
		});

		it('keeps every facet through edits on both sides of each', () => {
			const record = saved(original, { text: 'look: #one, and then #two!' });
			expect(facetTexts(record)).toEqual(['#one', '#two']);
		});

		it("doesn't mind a hashtag that has no facet, away from the edit", () => {
			const original = post('made elsewhere #untagged and more');
			expect(edit(original, { text: 'made elsewhere #untagged and more text' }).ok).toBe(true);
		});

		it('handles emoji and other multi-byte text', () => {
			const text = 'café 🎉 #fête 👩‍👩‍👧 #two';
			const original = post(text, { facets: [tag(text, '#fête'), tag(text, '#two')] });

			const record = saved(original, { text: 'déjà café 🎉🎉 #fête 👩‍👩‍👧 #two' });
			expect(facetTexts(record)).toEqual(['#fête', '#two']);

			const swapped = saved(original, { text: 'café 🎊 #fête 👩‍👩‍👧 #two' });
			expect(facetTexts(swapped)).toEqual(['#fête', '#two']);
		});

		it('handles a change between two emoji that share their first half', () => {
			// 😀 and 😁 share a high surrogate
			const text = 'a😀 #x';
			const original = post(text, { facets: [tag(text, '#x')] });

			const record = saved(original, { text: 'a😁 #x' });
			expect(record.text).toBe('a😁 #x');
			expect(facetTexts(record)).toEqual(['#x']);
		});
	});

	describe('text limits', () => {
		it('refuses text over 300 characters', () => {
			expect(edit(post('hi'), { text: 'a'.repeat(301) })).toEqual({ ok: false, problem: 'too-long' });
			expect(edit(post('hi'), { text: '🎉'.repeat(300) }).ok).toBe(true);
		});

		it('refuses text over the lexicon limit of 3000 bytes, however few characters it shows', () => {
			// One character with 1500 accents on it
			expect(edit(post('hi'), { text: 'a' + '\u0301'.repeat(1500) })).toEqual({ ok: false, problem: 'too-long' });
		});

		it('refuses empty text without media', () => {
			expect(edit(post('hi'), { text: '  ' })).toEqual({ ok: false, problem: 'empty' });
		});

		it('allows empty text with an image', () => {
			const original = post('hi', {
				embed: {
					$type: 'app.bsky.embed.images',
					images: [{ alt: '', image: BLOB, aspectRatio: { width: 1, height: 1 } }],
				},
			});
			expect(saved(original, { text: '' }).text).toBe('');
		});
	});

	describe('languages', () => {
		it('changes the languages', () => {
			expect(saved(post('hi', { langs: ['en'] }), { langs: ['ja'] }).langs).toEqual(['ja']);
		});

		it('removes the field when no language is left', () => {
			expect(saved(post('hi', { langs: ['en'] }), { langs: [] })).not.toHaveProperty('langs');
		});
	});

	describe('alt text', () => {
		it('lists and changes the alt text of images', () => {
			const original = post('hi', {
				embed: {
					$type: 'app.bsky.embed.images',
					images: [
						{ alt: 'one', image: BLOB },
						{ alt: 'two', image: BLOB },
					],
				},
			});

			expect(getEditableMedia(original)).toEqual([
				{ kind: 'image', alt: 'one' },
				{ kind: 'image', alt: 'two' },
			]);

			const record = saved(original, { alts: ['one', 'a cat'] });
			expect(record.embed).toEqual({
				$type: 'app.bsky.embed.images',
				images: [
					{ alt: 'one', image: BLOB },
					{ alt: 'a cat', image: BLOB },
				],
			});
		});

		it('adds alt text to a video that had none', () => {
			const original = post('hi', { embed: { $type: 'app.bsky.embed.video', video: BLOB } });

			expect(getEditableMedia(original)).toEqual([{ kind: 'video', alt: '' }]);
			expect(saved(original, { alts: ['a dog'] }).embed).toEqual({
				$type: 'app.bsky.embed.video',
				video: BLOB,
				alt: 'a dog',
			});
		});

		it('changes alt text inside recordWithMedia, keeping the quote', () => {
			const quote = {
				$type: 'app.bsky.embed.record',
				record: { uri: 'at://did:plc:a/app.bsky.feed.post/1', cid: 'bafyquote' },
			} as const;
			const original = post('hi', {
				embed: {
					$type: 'app.bsky.embed.recordWithMedia',
					record: quote as any,
					media: { $type: 'app.bsky.embed.images', images: [{ alt: 'old', image: BLOB }] },
				},
			});

			const record = saved(original, { alts: ['new'] });
			expect(record.embed).toEqual({
				$type: 'app.bsky.embed.recordWithMedia',
				record: quote,
				media: { $type: 'app.bsky.embed.images', images: [{ alt: 'new', image: BLOB }] },
			});
		});

		it('refuses alt text over the limit', () => {
			const original = post('hi', {
				embed: { $type: 'app.bsky.embed.images', images: [{ alt: '', image: BLOB }] },
			});
			expect(edit(original, { alts: ['a'.repeat(5001)] })).toEqual({ ok: false, problem: 'alt-too-long' });
		});
	});

	describe('content warnings', () => {
		it('adds a label', () => {
			const record = saved(post('hi'), { labels: ['nudity'] });
			expect(record.labels).toEqual({
				$type: 'com.atproto.label.defs#selfLabels',
				values: [{ val: 'nudity' }],
			});
		});

		it('adds a label next to an existing one', () => {
			const original = post('hi', {
				labels: { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: 'sexual' }] },
			});

			expect(saved(original, { labels: ['sexual', 'graphic-media'] }).labels).toEqual({
				$type: 'com.atproto.label.defs#selfLabels',
				values: [{ val: 'sexual' }, { val: 'graphic-media' }],
			});
		});

		it('refuses removing a label', () => {
			const original = post('hi', {
				labels: { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: 'sexual' }] },
			});

			expect(edit(original, { labels: [] })).toEqual({ ok: false, problem: 'labels-removed' });
		});
	});
});
