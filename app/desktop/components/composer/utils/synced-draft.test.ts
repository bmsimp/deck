import { describe, expect, it, vi } from 'vitest';

import { AppBskyDraftDefs } from '@atcute/bluesky';
import { is } from '@atcute/lexicons';

import type { InteractionSettings } from '~/api/interaction-settings';
import { isSameDraft } from '~/api/stores/drafts';

import { signal } from '~/utils/signals';

import type { PostState } from './state';
import {
	type DraftDetails,
	type DraftMedia,
	buildSyncedDraft,
	describeMissingMedia,
	getDraftExtra,
	getDraftMediaPaths,
	getSyncProblem,
	readSyncedDraft,
} from './synced-draft';

vi.mock('~/api/globals/agent', () => ({ multiagent: {} }));
vi.mock('~/api/globals/platform', () => ({ systemLanguages: ['en'] }));

const DEVICE = '0b5bd0c5-6a9c-4d1b-8f0e-5a7a5d1c7f11';
const PHONE = { id: 'b7f5e0a2-3df5-4c0b-9d0b-0c9f8f3f0a22', name: 'iPhone' };

const QUOTE = 'at://did:plc:alicealicealicealicealic/app.bsky.feed.post/3mabcabcabc2a';
const CID = 'bafyreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku';

const EVERYONE: InteractionSettings = { gate: { type: 'e' }, quotesDisabled: false };
const NOBODY: InteractionSettings = {
	gate: { type: 'c', mentions: false, follows: false, followers: false, lists: [] },
	quotesDisabled: true,
};

const createPost = (post: Partial<PostState> = {}): PostState => ({
	text: 'hello',
	external: undefined,
	gif: undefined,
	video: undefined,
	record: undefined,
	images: [],
	tags: [],
	labels: [],
	languages: ['en'],
	missing: [],
	extra: undefined,
	_parsed: null,
	...post,
});

const build = (posts: PostState[], settings = EVERYONE, options = {}) => {
	return buildSyncedDraft(posts, {
		settings,
		deviceId: DEVICE,
		extra: undefined,
		paths: new Map(),
		cids: new Map([[QUOTE, CID]]),
		...options,
	});
};

const read = (
	draft: AppBskyDraftDefs.Draft,
	media: ReadonlyMap<string, DraftMedia> = new Map(),
	details?: DraftDetails,
) => {
	return readSyncedDraft(draft, { media, details, deviceId: DEVICE, defaultLanguages: ['en'] });
};

/** Saves the posts, and opens them in another browser that has the same media. */
const roundTrip = async (posts: PostState[], settings?: InteractionSettings) => {
	const { draft, media } = await build(posts, settings);
	expect(is(AppBskyDraftDefs.draftSchema, draft)).toBe(true);

	return { draft, ...read(draft, media) };
};

describe('saving a draft and opening it again', () => {
	it('keeps the text of every post', async () => {
		const { draft, posts } = await roundTrip([createPost({ text: 'one' }), createPost({ text: '' })]);

		expect(posts.map((post) => post.text)).toEqual(['one', '']);
		expect(draft).toMatchObject({ deviceId: DEVICE, deviceName: 'Skeetdeck', langs: ['en'] });
	});

	it('keeps images, their order and their descriptions', async () => {
		const [cat, dog] = [new Blob(['cat']), new Blob(['dog'])];
		const { draft, posts } = await roundTrip([
			createPost({
				images: [
					{ blob: cat, ratio: { width: 4, height: 3 }, alt: signal('A cat') },
					{ blob: dog, ratio: { width: 1, height: 2 }, alt: signal('') },
				],
				labels: ['nudity'],
			}),
		]);

		expect(draft.posts[0].embedImages).toBeUndefined();
		expect(draft.posts[0].embedGallery?.items).toHaveLength(2);
		expect(posts[0].labels).toEqual(['nudity']);
		expect(posts[0].missing).toEqual([]);
		expect(posts[0].images.map((img) => ({ ...img, alt: img.alt.value }))).toEqual([
			{ blob: cat, ratio: { width: 4, height: 3 }, alt: 'A cat' },
			{ blob: dog, ratio: { width: 1, height: 2 }, alt: '' },
		]);
	});

	it('keeps a video with its description and captions', async () => {
		const file = new Blob(['video'], { type: 'video/mp4' });
		const { posts } = await roundTrip([
			createPost({
				video: {
					file,
					ratio: { width: 16, height: 9 },
					alt: signal('A cat'),
					captions: [{ lang: 'en', file: new File(['WEBVTT\n\nMeow'], 'cat.vtt') }],
				},
			}),
		]);

		const video = posts[0].video!;
		expect(video.file).toBe(file);
		expect(video.ratio).toEqual({ width: 16, height: 9 });
		expect(video.alt.value).toBe('A cat');
		expect(video.captions.map((caption) => caption.lang)).toEqual(['en']);
		expect(await video.captions[0].file.text()).toBe('WEBVTT\n\nMeow');
	});

	it('keeps a GIF, with its description in the link like the official app does', async () => {
		const uri = 'https://static.klipy.com/ii/abc/de/f.gif?hh=200&ww=100&mp4=x&webm=y';
		const gif = {
			uri,
			title: 'Cat',
			preview: 'https://static.klipy.com/ii/abc/p.jpg',
			alt: signal('Cat & dog'),
		};
		const { draft, posts } = await roundTrip([createPost({ gif })]);

		expect(draft.posts[0].embedExternals).toEqual([{ uri: `${uri}&alt=Cat+%26+dog` }]);
		expect(posts[0].external).toBeUndefined();
		expect(posts[0].gif?.uri).toBe(uri);
		expect(posts[0].gif?.alt.value).toBe('Cat & dog');
	});

	it('keeps a link', async () => {
		const { posts } = await roundTrip([createPost({ external: 'https://example.com/?alt=1' })]);

		expect(posts[0].external).toBe('https://example.com/?alt=1');
		expect(posts[0].gif).toBeUndefined();
	});

	it('keeps a quote', async () => {
		const { draft, posts } = await roundTrip([createPost({ record: QUOTE })]);

		expect(draft.posts[0].embedRecords).toEqual([{ record: { uri: QUOTE, cid: CID } }]);
		expect(posts[0].record).toBe(QUOTE);
	});

	it('keeps "everyone", which a draft says by leaving the rules out', async () => {
		const { draft, gate, quotesDisabled } = await roundTrip([createPost()], EVERYONE);

		expect(draft).not.toHaveProperty('threadgateAllow');
		expect({ gate, quotesDisabled }).toEqual(EVERYONE);
	});

	it('keeps "nobody", which a draft says with an empty list', async () => {
		const { draft, gate, quotesDisabled } = await roundTrip([createPost()], NOBODY);

		expect(draft.threadgateAllow).toEqual([]);
		expect({ gate, quotesDisabled }).toEqual(NOBODY);
	});

	it('keeps custom reply settings', async () => {
		const gate = {
			type: 'c',
			mentions: true,
			follows: false,
			followers: true,
			lists: ['at://did:plc:alicealicealicealicealic/app.bsky.graph.list/3mabcabcabc2a'],
		} as const;
		const result = await roundTrip([createPost()], {
			gate: { ...gate, lists: [...gate.lists] },
			quotesDisabled: false,
		});

		expect(result.gate).toEqual(gate);
	});

	it('keeps where the media is, so that the same files are used', async () => {
		const blob = new Blob(['cat']);
		const image = { blob, ratio: { width: 1, height: 1 }, alt: signal('') };

		const first = await build([createPost({ images: [image] })]);
		const opened = read(first.draft, first.media);
		const second = await build(opened.posts, EVERYONE, { paths: opened.paths });

		expect(getDraftMediaPaths(first.draft)).toHaveLength(1);
		expect(getDraftMediaPaths(second.draft)).toEqual(getDraftMediaPaths(first.draft));
	});
});

describe('languages and hidden tags', () => {
	it('saves the distinct languages, 3 at most', async () => {
		const { draft } = await build([
			createPost({ languages: ['en', 'de'] }),
			createPost({ languages: ['de', 'fr', 'ja'] }),
		]);

		expect(draft.langs).toEqual(['en', 'de', 'fr']);
	});

	it("gives every post the draft's languages, or the default ones", () => {
		const posts = [{ text: 'a' }, { text: 'b' }];

		expect(read({ posts, langs: ['de', 'fr'] }).posts.map((post) => post.languages)).toEqual([
			['de', 'fr'],
			['de', 'fr'],
		]);
		expect(read({ posts }).posts.map((post) => post.languages)).toEqual([['en'], ['en']]);
	});

	it('restores what this browser remembers, unless the draft was changed elsewhere', async () => {
		const { draft, details } = await build([
			createPost({ languages: ['en'], tags: ['cats'] }),
			createPost({ languages: [], tags: [] }),
		]);

		const same = read(JSON.parse(JSON.stringify(draft)), undefined, details);
		expect(same.posts.map(({ languages, tags }) => ({ languages, tags }))).toEqual([
			{ languages: ['en'], tags: ['cats'] },
			{ languages: [], tags: [] },
		]);

		const changed = read({ ...draft, posts: [{ text: 'other' }, draft.posts[1]] }, undefined, details);
		expect(changed.posts.map(({ languages, tags }) => ({ languages, tags }))).toEqual([
			{ languages: ['en'], tags: [] },
			{ languages: ['en'], tags: [] },
		]);
	});

	it('remembers the title and preview of a GIF, which the link lacks', async () => {
		const uri = 'https://static.klipy.com/ii/abc/de/f.gif?hh=200&ww=100&mp4=x';
		const { draft, details } = await build([
			createPost({ gif: { uri, title: 'Cat', preview: 'https://static.klipy.com/p.jpg', alt: signal('') } }),
		]);

		expect(read(draft, undefined, details).posts[0].gif).toMatchObject({
			title: 'Cat',
			preview: 'https://static.klipy.com/p.jpg',
		});
	});
});

describe('drafts from elsewhere', () => {
	const image = (path: string, alt?: string) => ({
		$type: 'app.bsky.draft.defs#draftEmbedImage' as const,
		localRef: { path },
		...(alt && { alt }),
	});

	it('keeps media that is on another device, and where it goes', async () => {
		const here = new Blob(['here']);
		const draft: AppBskyDraftDefs.Draft = {
			deviceId: PHONE.id,
			deviceName: PHONE.name,
			posts: [
				{
					text: 'a',
					embedGallery: { items: [image('image:1', 'One'), image('image:here'), image('image:2')] },
				},
				{
					text: 'b',
					embedVideos: [{ localRef: { path: 'video:1' }, captions: [{ lang: 'en', content: 'x' }] }],
				},
			],
		};

		const opened = read(draft, new Map([['image:here', { file: here, ratio: { width: 1, height: 1 } }]]));
		expect(opened.posts[0].images.map((img) => img.blob)).toEqual([here]);
		expect(opened.posts[0].missing).toMatchObject([
			{ kind: 'image', device: PHONE },
			{ kind: 'image', device: PHONE },
		]);
		expect(opened.posts[1].missing).toMatchObject([{ kind: 'video', device: PHONE }]);

		const saved = await build(opened.posts, EVERYONE, { paths: opened.paths });
		expect(saved.draft.posts[0].embedGallery).toEqual(draft.posts[0].embedGallery);
		expect(saved.draft.posts[1].embedVideos).toEqual(draft.posts[1].embedVideos);

		// The official app won't look for its own media in a draft that says it's from another device
		expect(saved.draft).toMatchObject({ deviceId: PHONE.id, deviceName: PHONE.name });
	});

	it('belongs to this device once the missing media is removed', async () => {
		const { posts } = read({
			deviceId: PHONE.id,
			deviceName: PHONE.name,
			posts: [{ text: 'a', embedGallery: { items: [image('image:1')] } }],
		});
		posts[0].missing = [];

		const { draft } = await build(posts);
		expect(draft.deviceId).toBe(DEVICE);
		expect(draft.posts[0]).toEqual({ text: 'a' });
	});

	it("doesn't name another device for media that was on this one", () => {
		const { posts } = read({
			deviceId: DEVICE,
			deviceName: 'Skeetdeck',
			posts: [{ text: 'a', embedGallery: { items: [image('image:1')] } }],
		});

		expect(posts[0].missing[0].device).toBeUndefined();
	});

	it('reads older images, and opens whole however many there are', () => {
		const paths = Array.from({ length: 10 }, (_, idx) => `image:${idx}`);
		const media = new Map(paths.map((path) => [path, { file: new Blob([path]), ratio: undefined }]));

		const { posts } = read(
			{
				posts: Array.from({ length: 40 }, () => ({
					text: 'a',
					embedImages: paths.slice(0, 4).map((path) => image(path)),
					embedGallery: { items: paths.slice(4).map((path) => image(path)) },
				})),
			},
			media,
		);

		expect(posts).toHaveLength(40);
		expect(posts[39].images.map((img) => img.blob)).toEqual(paths.map((path) => media.get(path)!.file));
	});

	it('keeps fields that this app has no use for', async () => {
		const topic = { name: 'Cats' };
		const original = {
			posts: [{ text: 'a' }, { text: 'b', topic } as AppBskyDraftDefs.DraftPost],
			future: 1,
		} as AppBskyDraftDefs.Draft;

		const { posts } = read(original);
		const { draft } = await build(posts.slice(1), EVERYONE, { extra: getDraftExtra(original) });
		expect(draft).toMatchObject({ posts: [{ text: 'b', topic }], future: 1 });
	});
});

describe('describeMissingMedia', () => {
	const item = { localRef: { path: 'a' } };
	const image = { kind: 'image', index: 0, item, device: PHONE } as const;

	it.each([
		[[image], '1 image is on another device (iPhone)'],
		[[image, image], '2 images are on another device (iPhone)'],
		[[image, { ...image, kind: 'video' as const }], '1 image and 1 video are on another device (iPhone)'],
		[[{ ...image, device: { id: 'x' } }], '1 image is on another device'],
		[[{ ...image, device: undefined }], '1 image is no longer in this browser'],
	])('%#', (missing, text) => {
		expect(describeMissingMedia(missing)).toBe(text);
	});
});

describe('isSameDraft', () => {
	it('ignores how the fields are ordered and ones that are undefined', () => {
		const draft = { posts: [{ text: 'a', labels: undefined }], langs: ['en'] };

		expect(isSameDraft(draft, { langs: ['en'], posts: [{ text: 'a' }] })).toBe(true);
		expect(isSameDraft(draft, { langs: ['en'], posts: [{ text: 'b' }] })).toBe(false);
	});
});

describe('getSyncProblem', () => {
	it('allows what fits in a draft', () => {
		expect(getSyncProblem([createPost({ text: 'a'.repeat(1000) })])).toBeUndefined();
	});

	it.each([
		['text with too many characters', { text: 'a'.repeat(1001) }, /1,?000 characters/],
		['text with too many bytes', { text: '👨‍👩‍👧‍👦'.repeat(500) }, /too long/],
		[
			'an image description',
			{ images: [{ blob: new Blob(), ratio: { width: 1, height: 1 }, alt: signal('a'.repeat(2001)) }] },
			/description/,
		],
		[
			'captions',
			{
				video: {
					file: new Blob(),
					ratio: undefined,
					alt: signal(''),
					captions: [{ lang: 'en', file: new File(['a'.repeat(10_001)], 'a.vtt') }],
				},
			},
			/captions/i,
		],
	])('refuses %s', (_name, post, message) => {
		expect(getSyncProblem([createPost(), createPost(post)])).toMatch(message);
	});
});
