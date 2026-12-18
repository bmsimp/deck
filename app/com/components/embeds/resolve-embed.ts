import type {
	AppBskyEmbedExternal,
	AppBskyEmbedImages,
	AppBskyEmbedRecord,
	AppBskyEmbedVideo,
	AppBskyFeedDefs,
} from '@atcute/bluesky';

import { asGalleryView, galleryToImages } from './gallery';

export interface ResolvedEmbed {
	image?: AppBskyEmbedImages.View;
	link?: AppBskyEmbedExternal.ViewExternal;
	record?: AppBskyEmbedRecord.View['record'];
	video?: AppBskyEmbedVideo.View;
	/** `image` came from a gallery (`app.bsky.embed.gallery`), shown as a sideways strip */
	gallery?: true;
	/** The embed (or part of it) is of a type we can't render */
	unsupported: boolean;
}

/**
 * Splits a post's embed view into the parts `Embed` renders. Galleries are
 * mapped to an images view; anything we don't know how to render is flagged as
 * `unsupported` so it gets a fallback instead of vanishing.
 */
export const resolveEmbed = (embed: AppBskyFeedDefs.PostView['embed']): ResolvedEmbed => {
	let image: AppBskyEmbedImages.View | undefined;
	let link: AppBskyEmbedExternal.ViewExternal | undefined;
	let record: AppBskyEmbedRecord.View['record'] | undefined;
	let video: AppBskyEmbedVideo.View | undefined;
	let gallery: true | undefined;
	let unsupported = false;

	if (embed) {
		const type = embed.$type;
		const galleryView = asGalleryView(embed);

		if (galleryView) {
			image = galleryToImages(galleryView);
			gallery = true;
			// some items are of a type we don't know how to render yet
			unsupported = image.images.length < galleryView.items.length;
		} else if (type === 'app.bsky.embed.external#view') {
			link = embed.external;
		} else if (type === 'app.bsky.embed.images#view') {
			image = embed;
		} else if (type === 'app.bsky.embed.record#view') {
			record = embed.record;
		} else if (type === 'app.bsky.embed.recordWithMedia#view') {
			const rec = embed.record.record;

			const media = embed.media;
			const mediatype = media.$type;
			const mediaGallery = asGalleryView(media);

			record = rec;

			if (mediaGallery) {
				image = galleryToImages(mediaGallery);
				gallery = true;
				unsupported = image.images.length < mediaGallery.items.length;
			} else if (mediatype === 'app.bsky.embed.external#view') {
				link = media.external;
			} else if (mediatype === 'app.bsky.embed.images#view') {
				image = media;
			} else if (mediatype === 'app.bsky.embed.video#view') {
				video = media;
			} else {
				unsupported = true;
			}
		} else if (type === 'app.bsky.embed.video#view') {
			video = embed;
		} else {
			unsupported = true;
		}
	}

	if (image && image.images.length === 0) {
		image = undefined;
		gallery = undefined;
	}

	return { image, link, record, video, gallery, unsupported };
};
