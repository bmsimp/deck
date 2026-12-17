import type { GenericUri } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { compressLinkThumb } from '~/utils/image';

import { followAbortSignal } from '../utils/misc';

import type { LinkMeta } from './get-link-meta';

// KLIPY's Tenor-compatible API. Requests have to come straight from the user's
// browser, its rules don't allow proxying them, so the key is public.
const KLIPY_ENDPOINT = 'https://api.klipy.com/v2';
const KLIPY_KEY = import.meta.env.VITE_KLIPY_KEY;

/** GIFs can't be searched without a key, so nothing should offer it */
export const isGifSearchAvailable = !!KLIPY_KEY;

/** Highest rating that search results can have */
export type GifRating = 'g' | 'pg' | 'pg-13' | 'r';

export const DEFAULT_GIF_RATING: GifRating = 'pg-13';

const CONTENT_FILTERS: Record<GifRating, string> = {
	g: 'high',
	pg: 'medium',
	'pg-13': 'low',
	r: 'off',
};

interface KlipyMedia {
	url: string;
	dims: [width: number, height: number];
}

export interface KlipyGif {
	id: string;
	title: string;
	content_description: string;
	media_formats: {
		gif?: KlipyMedia;
		tinygif?: KlipyMedia;
		preview?: KlipyMedia;
		webp?: KlipyMedia;
		mp4?: KlipyMedia;
		webm?: KlipyMedia;
	};
}

interface KlipyResponse {
	results: KlipyGif[];
	next?: string;
}

export interface Gif {
	id: string;
	/** Link to be embedded in the post, see `detectSnippet` for how it's read */
	uri: string;
	title: string;
	/** Still image */
	preview: string;
	/** Animated image, for showing in search results */
	animated: string;
}

export interface GifPage {
	cursor: string | undefined;
	gifs: Gif[];
}

const getFileSlug = (media: KlipyMedia | undefined): string | undefined => {
	return media && /\/([\w-]+)\.\w+$/.exec(media.url)?.[1];
};

/** Returns undefined if the GIF lacks the files needed to play it in a post */
export const toGif = (item: KlipyGif): Gif | undefined => {
	const { gif, tinygif, preview, webp, mp4, webm } = item.media_formats;

	const mp4Slug = getFileSlug(mp4);
	const webmSlug = getFileSlug(webm);

	if (!gif || !preview || (!mp4Slug && !webmSlug)) {
		return;
	}

	// Same format as the official app. KLIPY names every file differently, so the
	// video files can only be found if their names are in the link.
	const params = new URLSearchParams({ hh: '' + gif.dims[1], ww: '' + gif.dims[0] });
	if (mp4Slug) {
		params.set('mp4', mp4Slug);
	}
	if (webmSlug) {
		params.set('webm', webmSlug);
	}

	return {
		id: item.id,
		uri: `${gif.url}?${params}`,
		title: item.content_description || item.title,
		preview: preview.url,
		animated: (webp ?? tinygif ?? gif).url,
	};
};

const getKlipyUrl = (path: string, params: Record<string, string | undefined>) => {
	const url = new URL(`${KLIPY_ENDPOINT}/${path}`);
	const { language, region } = new Intl.Locale(navigator.language);

	url.searchParams.set('key', KLIPY_KEY!);
	url.searchParams.set('locale', region ? `${language}_${region}` : language);

	for (const name in params) {
		const value = params[name];
		if (value) {
			url.searchParams.set(name, value);
		}
	}

	return url;
};

/** Trending GIFs are returned if the query is empty */
export const getGifsKey = (query: string, rating: GifRating) => {
	return ['getGifs', query, rating] as const;
};
export const getGifs = async (
	ctx: QC<ReturnType<typeof getGifsKey>, string | undefined>,
): Promise<GifPage> => {
	const [, query, rating] = ctx.queryKey;

	const url = getKlipyUrl(query ? 'search' : 'featured', {
		q: query,
		contentfilter: CONTENT_FILTERS[rating],
		media_filter: 'gif,tinygif,preview,webp,mp4,webm',
		limit: '30',
		pos: ctx.pageParam,
	});

	const response = await fetch(url, {
		signal: followAbortSignal([ctx.signal, AbortSignal.timeout(10_000)]),
	});

	if (!response.ok) {
		if (response.status === 429) {
			throw new Error(`Too many GIF searches right now, try again later`);
		}

		throw new Error(`Failed to contact KLIPY: response error ${response.status}`);
	}

	const data = (await response.json()) as KlipyResponse;

	return {
		cursor: (data.results.length > 0 && data.next) || undefined,
		gifs: data.results.map(toGif).filter((gif) => gif !== undefined),
	};
};

/** Tells KLIPY that a search result was picked, which it asks for to improve its results */
export const registerGifShare = (gif: Gif, query: string) => {
	fetch(getKlipyUrl('registershare', { id: gif.id, q: query })).catch(() => {});
};

/** `Alt: ` marks alt text written by the user, `ALT: ` marks the default one */
export const getGifDescription = (title: string, alt: string) => {
	return alt ? `Alt: ${alt}` : `ALT: ${title}`;
};

/** Returns the alt text if it was written by the user */
export const getGifUserAlt = (description: string) => {
	return description.startsWith('Alt: ') ? description.slice(5) : '';
};

export const getGifLinkMeta = async (
	gif: { uri: string; title: string; preview: Blob | string | undefined },
	alt: string,
): Promise<LinkMeta> => {
	let thumb: Blob | undefined;

	// The GIF is still playable without a thumbnail
	if (typeof gif.preview === 'string') {
		try {
			const response = await fetch(gif.preview, { signal: AbortSignal.timeout(10_000) });

			if (response.ok) {
				const result = await compressLinkThumb(await response.blob());
				thumb = result.blob;
			}
		} catch {}
	} else {
		thumb = gif.preview;
	}

	return {
		uri: gif.uri as GenericUri,
		title: gif.title,
		description: getGifDescription(gif.title, alt),
		thumb: thumb,
	};
};
