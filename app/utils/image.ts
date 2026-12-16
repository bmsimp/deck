import { remove as removeExif } from '@mary/exif-rm';

import type { Signal } from './signals';

interface EmbedImageLimits {
	/** Largest accepted blob, in bytes. */
	maxSize: number;
	/** Longest accepted edge, in pixels. */
	maxDimension: number;
}

// `app.bsky.embed.images#image` accepts up to 2 MB; Bluesky's announcement
// (https://bsky.app/profile/bsky.app/post/3mk4lzkrnk22d) pairs that with up to
// 4000px on the long edge.
const POST_IMAGE_LIMITS: EmbedImageLimits = { maxSize: 2_000_000, maxDimension: 4_000 };

// `app.bsky.embed.external#external` thumbnails are still capped at 1 MB.
const LINK_THUMB_LIMITS: EmbedImageLimits = { maxSize: 1_000_000, maxDimension: 2_000 };

// `app.bsky.actor.profile` avatars and banners are still capped at 1 MB.
const PROFILE_IMAGE_MAX_SIZE = 1_000_000;

export interface CompressResult {
	blob: Blob;
	ratio: {
		width: number;
		height: number;
	};
}

export interface ComposedImage {
	blob: Blob;
	ratio: {
		width: number;
		height: number;
	};
	alt: Signal<string>;
}

export interface CompressProfileImageOptions {
	aspectRatio: number;
	maxWidth: number;
	maxHeight: number;
}

export const compressPostImage = (blob: Blob): Promise<CompressResult> => {
	return compressEmbedImage(blob, POST_IMAGE_LIMITS);
};

export const compressLinkThumb = (blob: Blob): Promise<CompressResult> => {
	return compressEmbedImage(blob, LINK_THUMB_LIMITS);
};

// When even the lowest quality doesn't fit at the full dimension, fall back to
// smaller ones; the last step matches the pre-2 MB 2000px post image size.
const DIMENSION_STEPS = [1, 0.75, 0.5];

const compressEmbedImage = async (
	blob: Blob,
	{ maxSize, maxDimension }: EmbedImageLimits,
): Promise<CompressResult> => {
	{
		const exifRemoved = removeExif(new Uint8Array(await blob.arrayBuffer()));

		// have the images be read again below, to make sure the exif removal code
		// is working as intended.
		if (exifRemoved !== null) {
			// `remove()` always returns a freshly allocated, ArrayBuffer-backed copy
			blob = new Blob([exifRemoved as Uint8Array<ArrayBuffer>], { type: blob.type });
		}
	}

	const image = await getImageFromBlob(blob);

	if (blob.size <= maxSize && image.naturalWidth <= maxDimension && image.naturalHeight <= maxDimension) {
		return { blob: blob, ratio: { width: image.naturalWidth, height: image.naturalHeight } };
	}

	const large = blob.size > maxSize * 1.5;

	for (const step of DIMENSION_STEPS) {
		const dimension = Math.floor(maxDimension * step);
		const [canvas, width, height] = getResizedImage(image, dimension, dimension, Crop.CONTAIN);

		for (let q = large ? 90 : 100; q >= 70; q -= 10) {
			const result = await canvas.convertToBlob({
				// WEBP yields a smaller image size on average
				type: 'image/webp',
				quality: q / 100,
			});

			if (result.size <= maxSize) {
				return { blob: result, ratio: { width: width, height: height } };
			}
		}
	}

	throw new Error(`Unable to compress image according to criteria`);
};

export const compressProfileImage = async (
	blob: Blob,
	maxW: number,
	maxH: number,
): Promise<CompressResult> => {
	const type = blob.type;
	const isEligible = type === 'image/jpeg' || type === 'image/png';

	if (isEligible) {
		const exifRemoved = removeExif(new Uint8Array(await blob.arrayBuffer()));

		if (exifRemoved !== null) {
			// `remove()` always returns a freshly allocated, ArrayBuffer-backed copy
			blob = new Blob([exifRemoved as Uint8Array<ArrayBuffer>], { type: blob.type });
		}
	}

	const image = await getImageFromBlob(blob);

	if (isEligible && blob.size <= PROFILE_IMAGE_MAX_SIZE) {
		return { blob: blob, ratio: { width: image.naturalWidth, height: image.naturalHeight } };
	}

	const [canvas, width, height] = getResizedImage(image, maxW, maxH, Crop.COVER);
	const large = blob.size > PROFILE_IMAGE_MAX_SIZE * 1.5;

	for (let q = large ? 90 : 100; q >= 70; q -= 10) {
		const result = await canvas.convertToBlob({
			// Profile avatars and banners only accepts PNG and JPEG
			type: 'image/jpeg',
			quality: q / 100,
		});

		if (result.size < PROFILE_IMAGE_MAX_SIZE) {
			return { blob: result, ratio: { width: width, height: height } };
		}
	}

	throw new Error(`Unable to compress image according to criteria`);
};

export const getImageFromBlob = (blob: Blob): Promise<HTMLImageElement> => {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		const image = document.createElement('img');

		if (!blob.type.startsWith('image/')) {
			return reject(new Error(`Blob is not an image`));
		}

		image.onload = () => {
			resolve(image);
		};
		image.onerror = () => {
			reject(new Error(`Failed to load image`));
		};

		reader.onload = () => {
			image.src = reader.result as string;
		};
		reader.onerror = () => {
			reject(new Error(`Failed to load image`));
		};

		reader.readAsDataURL(blob);
	});
};

const enum Crop {
	CONTAIN,
	COVER,
	STRETCH,
}

export const getResizedImage = (img: HTMLImageElement, maxW: number, maxH: number, mode: Crop) => {
	let scale = 1;
	let w = img.naturalWidth;
	let h = img.naturalHeight;

	if (w > maxW || h > maxH) {
		if (mode === Crop.COVER) {
			scale = w < h ? maxW / w : maxH / h;
		} else if (mode === Crop.CONTAIN) {
			scale = w > h ? maxW / w : maxH / h;
		}

		w = Math.floor(w * scale);
		h = Math.floor(h * scale);
	}

	const canvas = new OffscreenCanvas(w, h);
	const ctx = canvas.getContext('2d');

	if (!ctx) {
		throw new Error(`Failed to compress image, unable to create canvas`);
	}

	ctx.drawImage(img, 0, 0, w, h);

	return [canvas, w, h] as const;
};
