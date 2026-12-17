import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { SnippetType, detectSnippet } from '~/com/lib/snippet';

import type { GifRating, KlipyGif } from './get-gifs';

vi.mock('~/utils/image', () => ({ compressLinkThumb: async (blob: Blob) => ({ blob }) }));

let mod: typeof import('./get-gifs');

beforeAll(async () => {
	// Read on import
	vi.stubEnv('VITE_KLIPY_KEY', 'test-key');
	mod = await import('./get-gifs');
});

const BASE = 'https://static.klipy.com/ii/f87f46a2c5aeaeed4c68910815f73eaf/84/09';

const item = (overrides: Partial<KlipyGif> = {}): KlipyGif => ({
	id: '2484942301552561',
	title: 'Chatty Cat',
	content_description: '',
	media_formats: {
		gif: { url: `${BASE}/VBhPiYbU.gif`, dims: [220, 229] },
		tinygif: { url: `${BASE}/M7ThMWi7.gif`, dims: [220, 229] },
		preview: { url: `${BASE}/wFsJbSTT.jpg`, dims: [220, 229] },
		webp: { url: `${BASE}/8l3Tirpu.webp`, dims: [220, 230] },
		mp4: { url: `${BASE}/vmABfQaq.mp4`, dims: [220, 230] },
		webm: { url: `${BASE}/RQ8KfRU8.webm`, dims: [220, 229] },
	},
	...overrides,
});

const mockFetch = (body: unknown, status = 200) => {
	const fetch = vi.fn(async (_url: URL | string, _init?: RequestInit) => Response.json(body, { status }));
	vi.stubGlobal('fetch', fetch);
	return fetch;
};

const request = (query: string, rating: GifRating, pageParam?: string) => {
	const signal = new AbortController().signal;
	return mod.getGifs({ queryKey: mod.getGifsKey(query, rating), pageParam, signal } as any);
};

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('toGif', () => {
	it('makes the same link as the official app, which plays in a post', () => {
		const gif = mod.toGif(item())!;

		expect(gif).toEqual({
			id: '2484942301552561',
			uri: `${BASE}/VBhPiYbU.gif?hh=229&ww=220&mp4=vmABfQaq&webm=RQ8KfRU8`,
			title: 'Chatty Cat',
			preview: `${BASE}/wFsJbSTT.jpg`,
			animated: `${BASE}/8l3Tirpu.webp`,
		});

		const description = mod.getGifDescription(gif.title, 'a cat talking');
		expect(detectSnippet({ uri: gif.uri as `${string}:${string}`, description })).toEqual({
			t: SnippetType.BLUESKY_GIF,
			s: [
				{ u: `${BASE}/RQ8KfRU8.webm`, t: 'video/webm' },
				{ u: `${BASE}/vmABfQaq.mp4`, t: 'video/mp4' },
			],
			r: '220/229',
			d: 'a cat talking',
		});
	});

	it('prefers the description over the title', () => {
		expect(mod.toGif(item({ content_description: 'A cat talks' }))!.title).toBe('A cat talks');
	});

	it('leaves out a GIF that has no video files', () => {
		const { mp4: _mp4, webm: _webm, ...media_formats } = item().media_formats;
		expect(mod.toGif(item({ media_formats }))).toBeUndefined();
	});
});

describe('getGifs', () => {
	it.each([
		['g', 'high'],
		['pg', 'medium'],
		['pg-13', 'low'],
		['r', 'off'],
	] as const)('asks for GIFs rated up to %s', async (rating, contentfilter) => {
		const fetch = mockFetch({ results: [], next: '' });
		await request('cat', rating);

		const url = fetch.mock.calls[0][0] as URL;
		expect(url.origin + url.pathname).toBe('https://api.klipy.com/v2/search');
		expect(Object.fromEntries(url.searchParams)).toMatchObject({ key: 'test-key', q: 'cat', contentfilter });
	});

	it('gets trending GIFs without a query', async () => {
		const fetch = mockFetch({ results: [item()], next: 'Mg==' });
		const page = await request('', 'pg-13');

		const url = fetch.mock.calls[0][0] as URL;
		expect(url.pathname).toBe('/v2/featured');
		expect(url.searchParams.has('q')).toBe(false);
		expect(page.gifs).toHaveLength(1);
		expect(page.cursor).toBe('Mg==');
	});

	it('continues from the cursor, and stops at an empty page', async () => {
		const fetch = mockFetch({ results: [], next: 'Mw==' });
		const page = await request('cat', 'pg-13', 'Mg==');

		expect((fetch.mock.calls[0][0] as URL).searchParams.get('pos')).toBe('Mg==');
		expect(page.cursor).toBeUndefined();
	});

	it('explains when the request limit is reached', async () => {
		mockFetch({}, 429);
		await expect(request('cat', 'pg-13')).rejects.toThrow('Too many GIF searches');
	});
});

describe('getGifLinkMeta', () => {
	const gif = { uri: 'https://static.klipy.com/ii/a/b/c.gif', title: 'Chatty Cat', preview: `${BASE}/p.jpg` };

	it('marks whether the alt text was written by the user', async () => {
		mockFetch({});

		expect(await mod.getGifLinkMeta(gif, '')).toMatchObject({ description: 'ALT: Chatty Cat' });
		expect(await mod.getGifLinkMeta(gif, 'a cat')).toMatchObject({ description: 'Alt: a cat' });
	});

	it('reads back alt text only if the user wrote it', () => {
		expect(mod.getGifUserAlt('Alt: a cat')).toBe('a cat');
		expect(mod.getGifUserAlt('ALT: Chatty Cat')).toBe('');
	});

	it('reuses the thumbnail of a post being redrafted', async () => {
		const fetch = mockFetch({});
		const preview = new Blob(['x']);

		expect((await mod.getGifLinkMeta({ ...gif, preview }, '')).thumb).toBe(preview);
		expect(fetch).not.toHaveBeenCalled();
	});

	it('can be posted without a thumbnail if it fails to load', async () => {
		mockFetch({}, 404);
		expect(await mod.getGifLinkMeta(gif, '')).toMatchObject({ uri: gif.uri, thumb: undefined });
	});
});
