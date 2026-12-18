import { describe, expect, it } from 'vitest';

import { quoteParts } from './quote-parts';

// What a quoted post shows, from the resolution of bmsimp/deck#132 (variant D).

const image = (thumb: string) => ({ thumb, fullsize: thumb, alt: '' });

const images = (...thumbs: string[]) => ({
	$type: 'app.bsky.embed.images#view' as const,
	images: thumbs.map(image),
});

const video = {
	$type: 'app.bsky.embed.video#view' as const,
	cid: 'cid',
	playlist: 'https://video.test/playlist.m3u8',
	thumbnail: 'https://video.test/poster.jpg',
};

const external = {
	$type: 'app.bsky.embed.external#view' as const,
	external: { uri: 'https://example.com', title: 'Example', description: '' },
};

const nested = {
	$type: 'app.bsky.embed.record#viewNotFound' as const,
	uri: 'at://did:plc:a/app.bsky.feed.post/1',
	notFound: true as const,
};

describe('quoteParts', () => {
	it('shows nothing extra for a text-only quote', () => {
		expect(quoteParts(undefined)).toEqual({});
	});

	it('thumbnails the first image, with a count of the others', () => {
		const parts = quoteParts(images('a.jpg', 'b.jpg', 'c.jpg') as any);

		expect(parts.image?.images).toHaveLength(3);
		expect(parts.thumb).toEqual({ src: 'a.jpg', more: 2 });
	});

	it('gives one image no count', () => {
		expect(quoteParts(images('a.jpg') as any).thumb).toEqual({ src: 'a.jpg', more: 0 });
	});

	it('thumbnails a video with its poster and a play button', () => {
		const parts = quoteParts(video as any);

		expect(parts.video).toBe(video);
		expect(parts.thumb).toEqual({ src: 'https://video.test/poster.jpg', more: 0, video: true });
	});

	it('shows link cards, which have no thumbnail', () => {
		const parts = quoteParts(external as any);

		expect(parts.link).toBe(external.external);
		expect(parts.thumb).toBeUndefined();
	});

	it('notes the record a quoted post quotes, alongside its media', () => {
		const parts = quoteParts({
			$type: 'app.bsky.embed.recordWithMedia#view',
			record: { record: nested },
			media: images('a.jpg'),
		} as any);

		expect(parts.nested).toBe(nested);
		expect(parts.thumb).toEqual({ src: 'a.jpg', more: 0 });
	});

	it('notes the record of a plain nested quote', () => {
		expect(quoteParts({ $type: 'app.bsky.embed.record#view', record: nested } as any).nested).toBe(nested);
	});
});
