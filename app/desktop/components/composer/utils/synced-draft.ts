import type { AppBskyDraftDefs } from '@atcute/bluesky';
import type { Cid, GenericUri, LanguageCode, ResourceUri } from '@atcute/lexicons';

import {
	type GateState,
	type InteractionSettings,
	areQuotesDisabled,
	buildEmbeddingRules,
	buildGateRules,
	parseGateRules,
} from '~/api/interaction-settings';
import { getUtf8Length } from '~/api/richtext/composer';
import { graphemeLen } from '~/api/richtext/intl';
import { isSameDraft } from '~/api/stores/drafts';

import type { ComposedImage } from '~/utils/image';
import { signal } from '~/utils/signals';

import type { ComposedGif, MissingMedia, PostState } from './state';

/**
 * Converts between what's in the composer and `app.bsky.draft.defs#draft`. Media
 * is never uploaded, a draft only has the paths that a device keeps it under.
 */

type Draft = AppBskyDraftDefs.Draft;
type DraftPost = AppBskyDraftDefs.DraftPost;
type DraftImage = AppBskyDraftDefs.DraftEmbedImage;
type DraftVideo = AppBskyDraftDefs.DraftEmbedVideo;

export interface DraftMedia {
	file: Blob;
	ratio: { width: number; height: number } | undefined;
}

/** What a draft can't hold, in the order of its posts */
export interface DraftPostDetails {
	tags: string[];
	languages: string[];
	gif: Pick<ComposedGif, 'title' | 'preview'> | undefined;
}

export interface DraftDetails {
	/** They're only for the draft as it was saved with them */
	draft: Draft;
	posts: DraftPostDetails[];
}

export const DEVICE_NAME = 'Skeetdeck';

// Limits of `app.bsky.draft.defs`
const MAX_LANGUAGES = 3;
const MAX_TEXT_GRAPHEMES = 1_000;
const MAX_TEXT_BYTES = 10_000;
const MAX_ALT_GRAPHEMES = 2_000;
const MAX_CAPTION_BYTES = 10_000;

// Limit of links in general
const MAX_URI_BYTES = 8_192;

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

const isImage = (item: { $type?: string }): item is DraftImage => {
	return item.$type === undefined || item.$type === 'app.bsky.draft.defs#draftEmbedImage';
};

/** Newer apps might have other things in here than images */
const getImages = (post: DraftPost): DraftImage[] => {
	return [...(post.embedImages ?? []), ...(post.embedGallery?.items ?? [])];
};

/** Every path that the draft has media under, on any device. */
export const getDraftMediaPaths = (draft: Draft): string[] => {
	return draft.posts.flatMap((post) => {
		const media = [...getImages(post).filter(isImage), ...(post.embedVideos ?? [])];
		return media.map((item) => item.localRef.path);
	});
};

const GIF_HOSTS = ['media.tenor.com', 'static.klipy.com'];
const POSITIVE_INT_RE = /^[1-9]\d*$/;

/** The official app keeps a GIF as a link, with its description in there. */
const writeGifLink = (gif: ComposedGif): string => {
	const alt = gif.alt.peek();
	if (!alt) {
		return gif.uri;
	}

	const url = new URL(gif.uri);
	url.searchParams.set('alt', alt);

	return url.href;
};

const readGifLink = (uri: string): { uri: string; preview: string; alt: string } | undefined => {
	const url = URL.canParse(uri) ? new URL(uri) : undefined;
	if (!url || !GIF_HOSTS.includes(url.host)) {
		return;
	}

	const { alt, hh = '', ww = '', ...rest } = Object.fromEntries(url.searchParams);
	if (!POSITIVE_INT_RE.test(hh) || !POSITIVE_INT_RE.test(ww)) {
		return;
	}

	const base = `${url.origin}${url.pathname}`;

	// Tenor's links are only recognized as GIFs with the size in this order
	return { uri: `${base}?${new URLSearchParams({ hh, ww, ...rest })}`, preview: base, alt: alt ?? '' };
};

/** Says why the posts can't be saved to Bluesky, if they can't. */
export const getSyncProblem = (posts: PostState[]): string | undefined => {
	for (let idx = 0, len = posts.length; idx < len; idx++) {
		const { text, images, gif, video } = posts[idx];
		const name = len > 1 ? `Post #${idx + 1}` : `This post`;

		if (graphemeLen(text) > MAX_TEXT_GRAPHEMES) {
			return `${name} has more than 1,000 characters, which is the most that drafts on Bluesky can have.`;
		}
		if (getUtf8Length(text) > MAX_TEXT_BYTES) {
			return `${name} is too long for drafts on Bluesky.`;
		}

		const alts = [...images.map((img) => img.alt.peek()), video?.alt.peek() ?? ''];
		if (alts.some((alt) => graphemeLen(alt) > MAX_ALT_GRAPHEMES)) {
			return `${name} has a media description with more than 2,000 characters, which is the most that drafts on Bluesky can have.`;
		}
		if (gif && getUtf8Length(writeGifLink(gif)) > MAX_URI_BYTES) {
			return `${name} has a GIF description that is too long for drafts on Bluesky.`;
		}
		if (video?.captions.some((caption) => caption.file.size > MAX_CAPTION_BYTES)) {
			return `${name} has captions larger than 10 kB, which is the most that drafts on Bluesky can have.`;
		}
	}
};

/** Says what's missing and where it might be. */
export const describeMissingMedia = (missing: MissingMedia[]): string => {
	const count = (kind: MissingMedia['kind'], name: string) => {
		const amount = missing.filter((item) => item.kind === kind).length;
		return amount > 0 && `${amount} ${name}${amount > 1 ? 's' : ''}`;
	};

	const subject = [count('image', 'image'), count('video', 'video')].filter(Boolean).join(' and ');
	const verb = missing.length > 1 ? 'are' : 'is';

	const device = missing[0].device;
	if (!device) {
		return `${subject} ${verb} no longer in this browser`;
	}

	return `${subject} ${verb} on another device${device.name ? ` (${device.name})` : ''}`;
};

export interface BuildSyncedDraftOptions {
	/** Who can interact with the posts, defaults included */
	settings: InteractionSettings;
	deviceId: string;
	/** From the draft that was opened */
	extra: Record<string, unknown> | undefined;
	/** Where media is already kept */
	paths: ReadonlyMap<Blob, string>;
	/** CIDs of the quoted records, by URI */
	cids: ReadonlyMap<string, string>;
}

export interface BuiltSyncedDraft {
	draft: Draft;
	/** Everything the draft needs this browser to keep, by path */
	media: Map<string, DraftMedia>;
	details: DraftDetails;
}

export const buildSyncedDraft = async (
	posts: PostState[],
	{ settings, deviceId, extra, paths, cids }: BuildSyncedDraftOptions,
): Promise<BuiltSyncedDraft> => {
	const media = new Map<string, DraftMedia>();

	// Same kind of paths as the official app, which reads the type of a video from it
	const addMedia = (prefix: string, file: Blob, ratio: DraftMedia['ratio']): string => {
		const path = paths.get(file) ?? `${prefix}:${crypto.randomUUID()}`;
		media.set(path, { file, ratio: ratio && { width: ratio.width, height: ratio.height } });

		return path;
	};

	const buildPost = async (post: PostState): Promise<DraftPost> => {
		const { text, images, gif, video, record, missing } = post;
		const external = gif ? writeGifLink(gif) : post.external;

		const items = images.map((img): DraftImage & { $type: 'app.bsky.draft.defs#draftEmbedImage' } => ({
			$type: 'app.bsky.draft.defs#draftEmbedImage',
			localRef: { path: addMedia('image', img.blob, img.ratio) },
			alt: img.alt.peek() || undefined,
		}));
		const videos: DraftVideo[] = [];

		if (video) {
			videos.push({
				localRef: { path: addMedia(`video:${video.file.type || 'video/mp4'}`, video.file, video.ratio) },
				alt: video.alt.peek() || undefined,
				captions:
					video.captions.length > 0
						? await Promise.all(
								video.captions.map(async ({ lang, file }) => ({
									lang: lang as LanguageCode,
									content: await file.text(),
								})),
							)
						: undefined,
			});
		}

		for (const { kind, index, item } of missing) {
			if (kind === 'video') {
				videos.push(item as DraftVideo);
			} else {
				items.splice(index, 0, { $type: 'app.bsky.draft.defs#draftEmbedImage', ...(item as DraftImage) });
			}
		}

		return {
			...post.extra,
			text: text,
			labels:
				post.labels.length > 0
					? {
							$type: 'com.atproto.label.defs#selfLabels',
							values: post.labels.map((val) => ({ val })),
						}
					: undefined,
			embedGallery: items.length > 0 ? { items } : undefined,
			embedVideos: videos.length > 0 ? videos : undefined,
			embedExternals: external ? [{ uri: external as GenericUri }] : undefined,
			embedRecords: record ? [{ record: { uri: record, cid: cids.get(record)! as Cid } }] : undefined,
		};
	};

	const langs = [...new Set(posts.flatMap((post) => post.languages))].slice(0, MAX_LANGUAGES);

	// The official app only looks for media if the draft says that it's from there
	const origin = posts.flatMap((post) => post.missing).find((item) => item.device?.id)?.device;

	// Goes through JSON to leave out what's undefined, and anything reactive
	const draft = clone<Draft>({
		...extra,
		deviceId: origin ? origin.id : deviceId,
		deviceName: origin ? origin.name : DEVICE_NAME,
		posts: await Promise.all(posts.map(buildPost)),
		langs: langs.length > 0 ? (langs as LanguageCode[]) : undefined,
		threadgateAllow: buildGateRules(settings.gate),
		postgateEmbeddingRules: settings.quotesDisabled ? buildEmbeddingRules(true) : undefined,
	});

	return {
		draft,
		media,
		details: {
			draft,
			posts: posts.map(({ tags, languages, gif }) => ({
				tags: [...tags],
				languages: [...languages],
				gif: gif && { title: gif.title, preview: gif.preview },
			})),
		},
	};
};

export interface ReadSyncedDraftOptions {
	/** What this browser has, by path */
	media: ReadonlyMap<string, DraftMedia>;
	/** What this browser remembers about the draft, which can be outdated */
	details: DraftDetails | undefined;
	deviceId: string;
	defaultLanguages: string[];
}

export interface ReadSyncedDraft {
	posts: PostState[];
	gate: GateState;
	quotesDisabled: boolean;
	/** Where the media in the posts is kept */
	paths: Map<Blob, string>;
	/** Fields that this app has no use for */
	extra: Record<string, unknown> | undefined;
}

export const readSyncedDraft = (
	draft: Draft,
	{ media, details, deviceId, defaultLanguages }: ReadSyncedDraftOptions,
): ReadSyncedDraft => {
	const remembered = details && isSameDraft(details.draft, draft) ? details.posts : undefined;
	const device = draft.deviceId !== deviceId ? { id: draft.deviceId, name: draft.deviceName } : undefined;

	const paths = new Map<Blob, string>();
	const getMedia = (path: string | undefined): DraftMedia | undefined => {
		const found = path !== undefined ? media.get(path) : undefined;
		if (found) {
			paths.set(found.file, path!);
		}

		return found;
	};

	const posts = draft.posts.map((post, idx): PostState => {
		const { text, labels, embedImages, embedGallery, embedVideos, embedExternals, embedRecords, ...extra } =
			post;

		const own = remembered?.[idx];

		const images: ComposedImage[] = [];
		const missing: MissingMedia[] = [];

		getImages(post).forEach((item, index) => {
			const found = getMedia(isImage(item) ? item.localRef.path : undefined);

			if (found) {
				const ratio = found.ratio ?? { width: 1, height: 1 };
				images.push({ blob: found.file, ratio: { ...ratio }, alt: signal(item.alt ?? '') });
			} else {
				missing.push({ kind: 'image', index, item: clone(item), device });
			}
		});

		let video: PostState['video'];
		for (const item of embedVideos ?? []) {
			const found = getMedia(item.localRef.path);

			if (found) {
				video = {
					file: found.file,
					ratio: found.ratio && { ...found.ratio },
					alt: signal(item.alt ?? ''),
					captions: (item.captions ?? []).map(({ lang, content }) => ({
						lang: lang,
						file: new File([content], `${lang}.vtt`, { type: 'text/vtt' }),
					})),
				};
			} else {
				missing.push({ kind: 'video', index: 0, item: clone(item), device });
			}
		}

		const link = embedExternals?.[0]?.uri;
		const gif = link !== undefined && !(own && !own.gif) ? readGifLink(link) : undefined;

		return {
			text: text,
			external: !gif ? link : undefined,
			gif: gif && {
				uri: gif.uri,
				title: own?.gif?.title ?? (gif.alt || 'GIF'),
				preview: own?.gif ? own.gif.preview : gif.preview,
				alt: signal(gif.alt),
			},
			video: video,
			record: embedRecords?.[0]?.record.uri as ResourceUri | undefined,
			images: images,
			tags: own ? [...own.tags] : [],
			labels: labels?.values.map((label) => label.val) ?? [],
			languages: [...(own?.languages ?? draft.langs ?? defaultLanguages)],
			missing: missing,
			extra: getExtra(extra),

			_parsed: null,
		};
	});

	return {
		posts,
		gate: parseGateRules(draft.threadgateAllow),
		quotesDisabled: areQuotesDisabled(draft.postgateEmbeddingRules),
		paths,
		extra: getDraftExtra(draft),
	};
};

const getExtra = (fields: { $type?: string }): Record<string, unknown> | undefined => {
	const { $type: _, ...extra } = fields;
	return Object.keys(extra).length > 0 ? clone(extra) : undefined;
};

/** Fields of the draft itself that this app has no use for. */
export const getDraftExtra = (draft: Draft): Record<string, unknown> | undefined => {
	const {
		deviceId: _id,
		deviceName: _name,
		posts: _posts,
		langs: _langs,
		threadgateAllow: _gate,
		postgateEmbeddingRules: _rules,
		...extra
	} = draft;

	return getExtra(extra);
};
