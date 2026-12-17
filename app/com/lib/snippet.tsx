import type { AppBskyEmbedExternal } from '@atcute/bluesky';

export const enum SnippetType {
	LINK,
	BLUESKY_GIF,
	IFRAME,
}

export const enum SnippetSource {
	YOUTUBE,
	SOUNDCLOUD,
}

interface LinkSnippet {
	t: SnippetType.LINK;
	/** Domain name */
	d?: string;
}

export interface GifSource {
	/** Video URL */
	u: string;
	/** MIME type */
	t: 'video/webm' | 'video/mp4';
}

interface BlueskyGifSnippet {
	t: SnippetType.BLUESKY_GIF;
	/** Video sources, at least one; WebM comes before MP4 */
	s: GifSource[];
	/** Aspect ratio */
	r: string;
	/** Alt text description */
	d: string;
}

interface IframeSnippet {
	t: SnippetType.IFRAME;
	/** Source type */
	s: SnippetSource;
	/** Source domain */
	d: string;
	/** Iframe URL */
	u: string;
	/** Aspect ratio */
	r: string;
}

export type Snippet = LinkSnippet | BlueskyGifSnippet | IframeSnippet;

// Not looking for "Safari", because it's missing from the user agent of apps added
// to the iOS home screen. Chromium has "AppleWebKit" in its user agent as well.
const WEBKIT_RE = /^(?!.*(?:chrome|chromium|android)).*applewebkit/i;

/** WebKit stops looping WebM videos early, so it gets MP4 first. */
export const orderGifSources = (sources: GifSource[], userAgent: string): GifSource[] => {
	return WEBKIT_RE.test(userAgent) ? [...sources].reverse() : sources;
};

/** `Alt: ` marks alt text written by the user, `ALT: ` marks the default one */
const GIF_ALT_PREFIX_RE = /^(?:ALT|Alt): /;

const KLIPY_PATH_RE = /^(\/ii\/(?:[\w-]+\/)+)[\w-]+\.gif$/;
const KLIPY_SLUG_RE = /^[\w-]+$/;
const POSITIVE_INT_RE = /^[1-9]\d*$/;

export const detectSnippet = (
	link: Pick<AppBskyEmbedExternal.ViewExternal, 'uri' | 'description'>,
): Snippet => {
	const url = link.uri;

	let u: URL;
	let m: RegExpExecArray | null | undefined;

	try {
		u = new URL(url);

		if (u.protocol !== 'https:' && u.protocol !== 'http:') {
			return { t: SnippetType.LINK };
		}
	} catch {
		return { t: SnippetType.LINK };
	}

	const h = u.host;
	const p = u.pathname;
	const q = u.searchParams;

	const d = h.startsWith('www.') ? h.slice(4) : h;

	if (d === 'media.tenor.com') {
		// Bluesky GIFs
		if ((m = /\/([^/]+?AAAAC)\/([^/]+?)\?hh=(\d+?)&ww=(\d+?)$/.exec(url))) {
			const id = m[1].replace(/AAAAC$/, '');
			const file = m[2].replace(/\.gif$/, '');

			const width = m[4];
			const height = m[3];

			return {
				t: SnippetType.BLUESKY_GIF,
				s: [
					{ u: `https://t.gifs.bsky.app/${id}AAAP3/${file}.webm`, t: 'video/webm' },
					{ u: `https://t.gifs.bsky.app/${id}AAAP1/${file}.mp4`, t: 'video/mp4' },
				],
				r: `${width}/${height}`,
				d: link.description.replace(GIF_ALT_PREFIX_RE, ''),
			};
		}
	} else if (d === 'static.klipy.com') {
		// Bluesky GIFs. The videos sit beside the GIF under unrelated names, which
		// are only given in the query. Load them from KLIPY itself, its rules don't
		// allow rewriting media URLs to another host.
		const height = q.get('hh') ?? '';
		const width = q.get('ww') ?? '';

		if ((m = KLIPY_PATH_RE.exec(p)) && POSITIVE_INT_RE.test(height) && POSITIVE_INT_RE.test(width)) {
			const base = `https://static.klipy.com${m[1]}`;
			const webm = q.get('webm') ?? '';
			const mp4 = q.get('mp4') ?? '';

			const sources: GifSource[] = [];

			if (KLIPY_SLUG_RE.test(webm)) {
				sources.push({ u: `${base}${webm}.webm`, t: 'video/webm' });
			}
			if (KLIPY_SLUG_RE.test(mp4)) {
				sources.push({ u: `${base}${mp4}.mp4`, t: 'video/mp4' });
			}

			if (sources.length > 0) {
				return {
					t: SnippetType.BLUESKY_GIF,
					s: sources,
					r: `${width}/${height}`,
					d: link.description.replace(GIF_ALT_PREFIX_RE, ''),
				};
			}
		}
	} else if (d === 'youtube.com' || d === 'm.youtube.com' || d === 'music.youtube.com') {
		// YouTube iframe
		if (p === '/watch') {
			const videoId = q.get('v');
			const seek = q.get('t') || 0;

			return {
				t: SnippetType.IFRAME,
				s: SnippetSource.YOUTUBE,
				d: d,
				u: `https://www.youtube-nocookie.com/embed/${videoId}?start=${seek}&autoplay=1&playsinline=1`,
				r: d !== 'music.youtube.com' ? `16/9` : `1`,
			};
		}
		// else if ((m = /^\/shorts\/([^/]+?)$/.exec(p))) {
		// 	const videoId = m[1];

		// 	return {
		// 		t: SnippetType.IFRAME,
		// 		s: SnippetSource.YOUTUBE,
		// 		d: d,
		// 		u: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&playsinline=1`,
		// 		r: `9/16`,
		// 	};
		// }
	} else if (d === 'youtu.be') {
		// YouTube iframe
		if ((m = /^\/([^/]+?)$/.exec(p))) {
			const videoId = m[1];
			const seek = q.get('t') || 0;

			return {
				t: SnippetType.IFRAME,
				s: SnippetSource.YOUTUBE,
				d: d,
				u: `https://www.youtube-nocookie.com/embed/${videoId}?start=${seek}&autoplay=1&playsinline=1`,
				r: `16/9`,
			};
		}
	} else if (d === 'soundcloud.com' || d === 'www.soundcloud.com') {
		// SoundCloud embed
		if ((m = /^\/([^/]+?)(?:\/(?!reposts$)([^/]+?)|\/sets\/([^/]+?))?$/.exec(p))) {
			return {
				t: SnippetType.IFRAME,
				s: SnippetSource.SOUNDCLOUD,
				d: d,
				u: `https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&auto_play=true&visual=false&hide_related=true`,
				r: m[3] ? `1/1` : `16/9`,
			};
		}
	}

	{
		// Link snippet, always matches
		return {
			t: SnippetType.LINK,
			d: d,
		};
	}
};
