import type { AppBskyEmbedGallery, AppBskyEmbedImages } from '@atcute/bluesky';

/**
 * Returns the embed view (or `recordWithMedia` media) as a gallery view if it
 * is one.
 */
export const asGalleryView = (
	embed: { $type?: string } | undefined,
): AppBskyEmbedGallery.View | undefined => {
	return embed?.$type === 'app.bsky.embed.gallery#view' ? (embed as AppBskyEmbedGallery.View) : undefined;
};

/**
 * Converts a gallery view into an images view so it can reuse the image grid
 * and image viewer. Item types we don't know about are skipped.
 */
export const galleryToImages = (view: AppBskyEmbedGallery.View): AppBskyEmbedImages.View => {
	const images: AppBskyEmbedImages.ViewImage[] = [];

	for (const item of view.items) {
		// Open union: the AppView may send item types newer than our lexicons.
		const type: string | undefined = item.$type;
		if (type !== undefined && type !== 'app.bsky.embed.gallery#viewImage') {
			continue;
		}

		const { thumbnail, fullsize, alt, aspectRatio } = item;
		images.push({ thumb: thumbnail, fullsize, alt: alt ?? '', aspectRatio });
	}

	return { images };
};
