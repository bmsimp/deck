import { describe, expect, it } from 'vitest';

import { gifRatio, imageLayout, singleImageRatios, stripItemRatio, videoRatios } from './layout';

// Values from the resolution of bmsimp/deck#131 (variant D).

describe('imageLayout', () => {
	it('shows one image on its own', () => {
		expect(imageLayout(1, false)).toBe('single');
	});

	it('shows 2 to 4 images as a grid of that many', () => {
		expect(imageLayout(2, false)).toBe('grid-2');
		expect(imageLayout(3, false)).toBe('grid-3');
		expect(imageLayout(4, false)).toBe('grid-4');
	});

	it('shows a gallery as a sideways strip, however many images it has', () => {
		expect(imageLayout(5, true)).toBe('strip');
		expect(imageLayout(10, true)).toBe('strip');
		expect(imageLayout(3, true)).toBe('strip');
	});

	it('shows more than four images as a strip even outside a gallery', () => {
		expect(imageLayout(6, false)).toBe('strip');
	});
});

describe('singleImageRatios', () => {
	it('keeps a landscape image at its own shape when wide, capped at 16:9 when compact', () => {
		expect(singleImageRatios({ width: 2000, height: 1000 })).toEqual({ wide: 2, compact: 16 / 9 });
	});

	it('keeps a square image square in both layouts', () => {
		expect(singleImageRatios({ width: 500, height: 500 })).toEqual({ wide: 1, compact: 1 });
	});

	it('cuts a tall image at 1:2 when wide and holds it at 4:5 when compact', () => {
		expect(singleImageRatios({ width: 100, height: 400 })).toEqual({ wide: 0.5, compact: 0.8 });
	});

	it('treats an image without a known shape as square', () => {
		expect(singleImageRatios(undefined)).toEqual({ wide: 1, compact: 1 });
	});
});

describe('videoRatios', () => {
	it('keeps the video shape when wide and always uses 16:9 when compact', () => {
		expect(videoRatios({ width: 9, height: 16 })).toEqual({ wide: 9 / 16, compact: 16 / 9 });
	});

	it('cuts a very tall video at 1:2 when wide', () => {
		expect(videoRatios({ width: 1, height: 3 }).wide).toBe(0.5);
	});

	it('assumes 16:9 for a video without a known shape', () => {
		expect(videoRatios(undefined)).toEqual({ wide: 16 / 9, compact: 16 / 9 });
	});
});

describe('stripItemRatio', () => {
	it('keeps each gallery image its own width between 2:3 and 3:2', () => {
		expect(stripItemRatio({ width: 1, height: 1 })).toBe(1);
		expect(stripItemRatio({ width: 3, height: 1 })).toBe(1.5);
		expect(stripItemRatio({ width: 1, height: 3 })).toBeCloseTo(2 / 3);
	});
});

describe('gifRatio', () => {
	it('reads the ratio from the snippet and caps it at 1:2', () => {
		expect(gifRatio('498/280')).toBeCloseTo(1.7786);
		expect(gifRatio('100/400')).toBe(0.5);
	});

	it('falls back to 16:9 for a ratio it cannot read', () => {
		expect(gifRatio('')).toBe(16 / 9);
		expect(gifRatio('0/0')).toBe(16 / 9);
	});
});
