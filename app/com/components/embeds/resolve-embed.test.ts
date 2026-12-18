import { describe, expect, it } from 'vitest';

import type { AppBskyFeedDefs } from '@atcute/bluesky';

import getPostsGallery from './__fixtures__/getPosts-gallery.json';
import { resolveEmbed } from './resolve-embed';

type Embed = AppBskyFeedDefs.PostView['embed'];

// Real `app.bsky.feed.getPosts` response for a public 5-image gallery post
// (at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3mnslrkd6ok2g).
const galleryPost = getPostsGallery.posts[0] as unknown as AppBskyFeedDefs.PostView;
const galleryEmbed = galleryPost.embed as Embed & { items: object[] };

const ALTS = [
	"We've increased the number of photos you can attach to a post from 4 to 10. That's why we're adding a carousel.",
	'The carousel only shows for posts with at least 5 photos.\nOld posts with photos will continue to show the regular grid layout.',
	'Each photo displays a numbered badge to make it super clear there are more photos to browse.',
	"We've improved the gesture handling so you don't accidentally open the drawer menu or go back/forward in your browser while swiping.",
	"We're always eager to hear your feedback. Let us know your thoughts about the new carousel!",
];

const QUOTED = { $type: 'app.bsky.embed.record#viewNotFound', uri: galleryPost.uri, notFound: true };

/** A quote post of {@link QUOTED} carrying `media` */
const quoteWithMedia = (media: object) => {
	return {
		$type: 'app.bsky.embed.recordWithMedia#view',
		record: { $type: 'app.bsky.embed.record#view', record: QUOTED },
		media,
	} as unknown as Embed;
};

describe('resolveEmbed', () => {
	it('shows every image of a gallery post, with its alt text', () => {
		const resolved = resolveEmbed(galleryPost.embed);

		expect(resolved.unsupported).toBe(false);
		expect(resolved.image?.images.map((img) => img.alt)).toEqual(ALTS);

		for (const img of resolved.image!.images) {
			expect(img.thumb).toMatch(/^https:\/\/cdn\.bsky\.app\/img\/feed_thumbnail\//);
			expect(img.fullsize).toMatch(/^https:\/\/cdn\.bsky\.app\/img\/feed_fullsize\//);
			expect(img.aspectRatio).toEqual({ width: 1000, height: 1000 });
		}
	});

	it('shows both the quote and the gallery when a quote post carries gallery media', () => {
		const resolved = resolveEmbed(quoteWithMedia(galleryEmbed));

		expect(resolved.record).toEqual(QUOTED);
		expect(resolved.image?.images.map((img) => img.alt)).toEqual(ALTS);
		expect(resolved.unsupported).toBe(false);
	});

	it('falls back for an embed type it does not know', () => {
		const embed = { $type: 'app.bsky.embed.hologram#view', hologram: {} } as unknown as Embed;

		expect(resolveEmbed(embed)).toEqual({ unsupported: true });
	});

	it('falls back for quote media of a type it does not know', () => {
		const resolved = resolveEmbed(quoteWithMedia({ $type: 'app.bsky.embed.hologram#view' }));

		expect(resolved.record).toEqual(QUOTED);
		expect(resolved.unsupported).toBe(true);
	});

	it('keeps the images it knows and falls back for gallery items it does not', () => {
		const embed = {
			...galleryEmbed,
			items: [...galleryEmbed.items, { $type: 'app.bsky.embed.gallery#viewHologram' }],
		} as unknown as Embed;

		const resolved = resolveEmbed(embed);

		expect(resolved.image?.images).toHaveLength(5);
		expect(resolved.unsupported).toBe(true);
	});

	it('marks a gallery, alone or as quote media, so it is shown as a strip', () => {
		expect(resolveEmbed(galleryPost.embed).gallery).toBe(true);
		expect(resolveEmbed(quoteWithMedia(galleryEmbed)).gallery).toBe(true);
	});

	it('does not mark a plain image embed as a gallery', () => {
		const images = { $type: 'app.bsky.embed.images#view', images: [{ thumb: 'a', fullsize: 'b', alt: '' }] };

		expect(resolveEmbed(images as unknown as Embed).gallery).toBeFalsy();
	});

	it('shows nothing for a post without an embed', () => {
		expect(resolveEmbed(undefined)).toEqual({ unsupported: false });
	});
});
