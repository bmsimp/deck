import type { AppBskyEmbedDefs } from '@atcute/bluesky';

/*
 * Shapes of media embeds, from the resolution of bmsimp/deck#131 (variant D).
 * Each embed has a wide (Bluesky) and a compact layout; CSS picks one by the
 * embed's own width (see `embeds.css`), so both ratios are worked out here.
 */

type AspectRatio = AppBskyEmbedDefs.AspectRatio | undefined;

export interface LayoutRatios {
	/** Width over height in the wide (Bluesky) layout */
	wide: number;
	/** Width over height in the compact layout */
	compact: number;
}

export type ImageLayout = 'single' | 'tiles-2' | 'tiles-3' | 'tiles-4' | 'strip';

/** Tallest shape any media box takes: 1:2 */
const TALLEST = 1 / 2;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const toRatio = (aspectRatio: AspectRatio, fallback: number) => {
	return aspectRatio && aspectRatio.width > 0 && aspectRatio.height > 0
		? aspectRatio.width / aspectRatio.height
		: fallback;
};

/** Galleries, and anything over four images, become a sideways strip */
export const imageLayout = (count: number, gallery: boolean): ImageLayout => {
	if (gallery || count > 4) {
		return 'strip';
	}

	return count === 1 ? 'single' : (`tiles-${count}` as ImageLayout);
};

/**
 * Wide: the image keeps its shape, tall ones cut at 1:2. Compact: always full
 * width, held between 4:5 and 16:9.
 */
export const singleImageRatios = (aspectRatio: AspectRatio): LayoutRatios => {
	const raw = toRatio(aspectRatio, 1);

	return { wide: Math.max(raw, TALLEST), compact: clamp(raw, 4 / 5, 16 / 9) };
};

/** A video's own shape, however tall, for the viewer */
export const videoRatio = (aspectRatio: AspectRatio): number => toRatio(aspectRatio, 16 / 9);

/** Wide: the video keeps its shape, cut at 1:2. Compact: always a 16:9 box. */
export const videoRatios = (aspectRatio: AspectRatio): LayoutRatios => {
	const raw = videoRatio(aspectRatio);

	return { wide: Math.max(raw, TALLEST), compact: 16 / 9 };
};

/** Each image in a gallery strip is its own width, between 2:3 and 3:2 */
export const stripItemRatio = (aspectRatio: AspectRatio): number => {
	return clamp(toRatio(aspectRatio, 1), 2 / 3, 3 / 2);
};

/** A GIF keeps the ratio from its snippet (`"w/h"`), cut at 1:2 */
export const gifRatio = (ratio: string): number => {
	const [width, height] = ratio.split('/').map(Number);

	return Math.max(toRatio({ width, height }, 16 / 9), TALLEST);
};
