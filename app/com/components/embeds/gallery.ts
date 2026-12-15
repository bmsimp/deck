import type { AppBskyEmbedDefs, AppBskyEmbedImages } from '@atcute/client/lexicons';

// TODO(#1): replace with @atcute types after upgrade
// Mirrors `app.bsky.embed.gallery#view` from
// https://github.com/bluesky-social/bsky/blob/main/lexicons/app/bsky/embed/gallery.json

export interface GalleryViewImage {
	$type?: 'app.bsky.embed.gallery#viewImage';
	thumbnail: string;
	fullsize: string;
	alt: string;
	aspectRatio: AppBskyEmbedDefs.AspectRatio;
}

export interface GalleryView {
	$type: 'app.bsky.embed.gallery#view';
	/** Open union, only `#viewImage` is defined so far */
	items: (GalleryViewImage | { $type: string })[];
}

/**
 * Returns the embed view (or `recordWithMedia` media) as a gallery view if it
 * is one. Not a type guard: the installed lexicon unions don't include
 * galleries yet, so narrowing them would produce `never`.
 */
export const asGalleryView = (embed: { $type?: string } | undefined): GalleryView | undefined => {
	return embed?.$type === 'app.bsky.embed.gallery#view' ? (embed as GalleryView) : undefined;
};

/**
 * Converts a gallery view into an images view so it can reuse the image grid
 * and image viewer. Item types we don't know about are skipped.
 */
export const galleryToImages = (view: GalleryView): AppBskyEmbedImages.View => {
	const images: AppBskyEmbedImages.ViewImage[] = [];

	for (const item of view.items) {
		if (item.$type !== undefined && item.$type !== 'app.bsky.embed.gallery#viewImage') {
			continue;
		}

		const { thumbnail, fullsize, alt, aspectRatio } = item as GalleryViewImage;
		images.push({ thumb: thumbnail, fullsize, alt: alt ?? '', aspectRatio });
	}

	return { images };
};
