import type { AppBskyFeedDefs } from '@atcute/bluesky';

import { type ResolvedEmbed, resolveEmbed } from './resolve-embed';

/** The square thumbnail beside a quote's text in the compact layout */
export interface QuoteThumb {
	src: string | undefined;
	/** How many more images there are than the one shown */
	more: number;
	/** It's a video's poster, shown with a play button */
	video?: true;
}

export interface QuoteParts extends Pick<ResolvedEmbed, 'image' | 'gallery' | 'video' | 'link'> {
	thumb?: QuoteThumb;
	/** The record the quoted post itself quotes */
	nested?: ResolvedEmbed['record'];
}

/**
 * Splits a quoted post's embed into what the quote shows: its media and link
 * card, the compact layout's thumbnail, and whatever it quotes in turn.
 */
export const quoteParts = (embed: AppBskyFeedDefs.PostView['embed']): QuoteParts => {
	if (!embed) {
		return {};
	}

	const { image, gallery, video, link, record } = resolveEmbed(embed);
	const parts: QuoteParts = {};

	if (image) {
		parts.image = image;
		parts.gallery = gallery;
		parts.thumb = { src: image.images[0].thumb, more: image.images.length - 1 };
	} else if (video) {
		parts.video = video;
		parts.thumb = { src: video.thumbnail, more: 0, video: true };
	}

	if (link) {
		parts.link = link;
	}

	if (record) {
		parts.nested = record;
	}

	return parts;
};
