import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import tailwindConfig from '../tailwind.config.js';

import { scaleFontSizes, scaleLineHeights } from './type-scale.js';

// Font size scales text only (bmsimp/deck#135). Spacing is in rem, so the
// root font size must stay put and every type size carries `--font-scale`.

const SCALE = 'var(--font-scale, 1)';

const readCss = (path: string) => {
	return readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
};

describe('scaleFontSizes', () => {
	it('multiplies the size and the line height, rounding the line height to whole px', () => {
		expect(scaleFontSizes({ post: ['0.9375rem', '1.25rem'] })).toEqual({
			post: [`calc(0.9375rem * ${SCALE})`, `round(calc(1.25rem * ${SCALE}), 1px)`],
		});
	});

	it('reads a line height given with other properties', () => {
		expect(scaleFontSizes({ sm: ['0.875rem', { lineHeight: '1.25rem' }] })).toEqual({
			sm: [`calc(0.875rem * ${SCALE})`, { lineHeight: `round(calc(1.25rem * ${SCALE}), 1px)` }],
		});
	});

	it('leaves a unitless line height alone, since it already follows the size', () => {
		expect(scaleFontSizes({ '6xl': ['3.75rem', { lineHeight: '1' }], meta: '13.1px' })).toEqual({
			'6xl': [`calc(3.75rem * ${SCALE})`, { lineHeight: '1' }],
			meta: `calc(13.1px * ${SCALE})`,
		});
	});
});

describe('scaleLineHeights', () => {
	it('scales fixed line heights and leaves unitless ones', () => {
		expect(scaleLineHeights({ 5: '1.25rem', reason: '17px', none: '1', tight: '1.25' })).toEqual({
			5: `round(calc(1.25rem * ${SCALE}), 1px)`,
			reason: `round(calc(17px * ${SCALE}), 1px)`,
			none: '1',
			tight: '1.25',
		});
	});
});

describe('the Tailwind theme', () => {
	const theme = tailwindConfig.theme as Record<string, any>;

	it('scales every text size', () => {
		for (const [name, value] of Object.entries(theme.fontSize)) {
			const size = Array.isArray(value) ? value[0] : value;
			expect(size, `text-${name}`).toContain(SCALE);
		}
	});

	it('scales every fixed line height', () => {
		for (const [name, value] of Object.entries(theme.lineHeight)) {
			if (/[a-z]$/.test(value as string)) {
				expect(value, `leading-${name}`).toContain(SCALE);
			}
		}
	});

	it('leaves spacing alone', () => {
		expect(JSON.stringify(theme.extend.spacing)).not.toContain('--font-scale');
	});
});

describe('the stylesheets', () => {
	it('give every fixed text size in embeds.css the scale', () => {
		const css = readCss('../com/styles/embeds.css');

		for (const [, decl] of css.matchAll(/(font-size:[^;]+);/g)) {
			expect(decl).toContain(SCALE);
		}
		for (const [, decl] of css.matchAll(/(line-height:\s*[\d.]+[a-z]+[^;]*);/g)) {
			expect(decl).toContain(SCALE);
		}
	});

	it('never change the root font size', () => {
		const css = readCss('../com/styles/theme.css');

		expect(css).not.toMatch(/(?:^|[\s,}]):root[^{,]*\{[^}]*font-size/);
		expect(css).not.toMatch(/(?:^|[\s,}])html[^{,]*\{[^}]*font-size/);
	});

	it('keep icons at the size they had, whatever the font size', () => {
		const css = readCss('../com/styles/theme.css');
		const icons = /:where\(svg\.lucide, svg\.tabler-icon\)\s*\{([^}]*)\}/.exec(css);

		expect(icons).not.toBeNull();
		expect(icons![1]).toMatch(/width:\s*calc\(1em \/ var\(--font-scale, 1\)\);/);
		expect(icons![1]).toMatch(/height:\s*calc\(1em \/ var\(--font-scale, 1\)\);/);
	});
});
