import { readFileSync, readdirSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const APP = fileURLToPath(new URL('..', import.meta.url));

const css = readFileSync(path.join(APP, 'com/styles/theme.css'), 'utf8');

/** The colours a palette sets, by variable name */
const palette = (name: string): Record<string, number[]> => {
	const body = new RegExp(`:root\\[data-theme='${name}'\\] \\{([^}]*)\\}`).exec(css)?.[1];
	expect(body, `no palette ${name}`).toBeDefined();

	return Object.fromEntries(
		Array.from(body!.matchAll(/--([\w-]+): (\d+) (\d+) (\d+);/g), (m) => [m[1], m.slice(2, 5).map(Number)]),
	);
};

const luminance = (rgb: number[]) => {
	const [r, g, b] = rgb.map((v) => {
		const c = v / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});

	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: number[], b: number[]) => {
	const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (light + 0.05) / (dark + 0.05);
};

/** Text, which needs 4.5:1 (WCAG AA), and what it's on */
const TEXT = [
	...['primary', 'muted-fg', 'link', 'positive', 'negative'].flatMap((fg) => [
		[fg, 'background'],
		[fg, 'background-dark'],
		[fg, 'muted'],
	]),
	['secondary-fg', 'background'],
	['like', 'background'],
	['action', 'background'],
	['primary-fg', 'primary'],
	['accent-fg', 'accent'],
	['accent-fg', 'accent-dark'],
	['button-fg', 'button'],
];

/** Outlines, dots and icons, which need 3:1 */
const GRAPHICS = [
	['input', 'background'],
	['secondary', 'background'],
	['unread', 'background'],
	['badge', 'background'],
];

describe.each(['golden-light', 'golden-dark'])('the %s palette', (name) => {
	const colors = palette(name);

	it('has every colour that Bluesky’s palettes set', () => {
		expect(Object.keys(palette('dim')).filter((key) => !(key in colors))).toEqual([]);
	});

	it.each(TEXT)('has readable %s text on %s', (fg, bg) => {
		expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(4.5);
	});

	it.each(GRAPHICS)('has a visible %s on %s', (fg, bg) => {
		expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(3);
	});

	it('has readable white text on danger', () => {
		expect(contrast([255, 255, 255], colors.danger)).toBeGreaterThanOrEqual(4.5);
	});
});

describe('components', () => {
	const files = ['com', 'desktop'].flatMap((dir) =>
		readdirSync(path.join(APP, dir), { recursive: true, encoding: 'utf8' })
			.filter((file) => /\.tsx?$/.test(file) && !/(^|[\\/])(node_modules|dist)[\\/]/.test(file))
			.map((file) => path.join(APP, dir, file)),
	);

	it('never put white on the accent, or use the accent as a text colour', () => {
		// Amber is too light for both. `text-accent-fg` and `text-link` are the ones to use.
		const wrong = files.filter((file) => {
			return readFileSync(file, 'utf8')
				.split('\n')
				.some((line) => /\bbg-accent(?![\w/-]).*\btext-white\b|\btext-accent(?!-fg)\b/.test(line));
		});

		expect(wrong.map((file) => path.relative(APP, file))).toEqual([]);
	});
});
