import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// Rules decided in bmsimp/deck#131 (media) and bmsimp/deck#132 (records) that live only in CSS.

const EMBEDS_CSS = fileURLToPath(new URL('../com/styles/embeds.css', import.meta.url));

const css = readFileSync(EMBEDS_CSS, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the first top-level rule for exactly `selector` */
const rule = (selector: string) => {
	const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const match = new RegExp(`(?:^|})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css);

	expect(match, `no rule for ${selector}`).not.toBeNull();
	return match![1];
};

describe('embeds.css', () => {
	it('gives the ALT badge a solid background in the theme colour, in every theme', () => {
		const badge = rule('.media-badge');

		expect(badge).toMatch(/background:\s*rgb\(var\(--background\)\);/);
		expect(badge).toMatch(/color:\s*rgb\(var\(--primary\)\);/);
	});

	it('switches to the wide layout by the embed’s own width, at 280px', () => {
		expect(rule('.embed-root')).toMatch(/container:\s*embed\s*\/\s*inline-size;/);
		expect(css).toMatch(/@container embed \(min-width: 280px\)/);
	});

	it('shares one card style: radius 12, a divider border, a stronger border on hover', () => {
		const card = rule('.embed-card');

		expect(card).toMatch(/border:\s*1px solid rgb\(var\(--divider\)\);/);
		expect(card).toMatch(/border-radius:\s*12px;/);
		expect(card).not.toMatch(/background/);
		expect(rule('.embed-card:hover')).toMatch(/border-color:\s*rgb\(var\(--muted-fg\) \/ 0\.6\);/);
	});

	it('lays galleries out as a strip that scrolls sideways with snap to the column edge', () => {
		const strip = rule('.media-strip');

		expect(strip).toMatch(/overflow-x:\s*auto;/);
		expect(strip).toMatch(/scroll-snap-type:\s*x mandatory;/);
		expect(strip).toMatch(/height:\s*clamp\(180px, 62cqw, 260px\);/);
		// Past the post's right padding, which follows the column's density
		expect(strip).toMatch(/margin-right:\s*calc\(-1 \* var\(--post-pad-r\)\);/);
	});

	it('measures a quote’s media on the quote’s own inner width', () => {
		expect(rule('.record-quote-media')).toMatch(/container:\s*embed\s*\/\s*inline-size;/);
	});

	it('gives galleries in quotes a shorter strip that stays inside the card', () => {
		const strip = rule('.record-quote-media .media-strip');

		expect(strip).toMatch(/height:\s*clamp\(150px, 62cqw, 220px\);/);
		expect(strip).toMatch(/margin-right:\s*0;/);
		expect(strip).toMatch(/padding-right:\s*0;/);
	});

	it('clamps quote text at 6 lines when compact and 20 when wide', () => {
		expect(rule('.record-quote-text')).toMatch(/-webkit-line-clamp:\s*6;/);

		const wide = css.slice(css.indexOf('@container embed (min-width: 280px)'));
		expect(wide).toMatch(/\.record-quote-text\s*\{[^}]*-webkit-line-clamp:\s*20;/);
	});

	it('colours placeholder labels and icons with --muted-fg', () => {
		expect(rule('.record-placeholder')).toMatch(/color:\s*rgb\(var\(--muted-fg\)\);/);
	});
});
