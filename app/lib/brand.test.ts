import { existsSync, readFileSync, readdirSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { webManifest } from './web-manifest';

const APP = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = path.join(APP, 'desktop/public');

const SELF = 'lib/brand.test.ts';
const SKIPPED = new Set(['node_modules', 'dist', 'dev-dist', '.wrangler']);

const textFiles = (dir: string): string[] => {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);

		if (entry.isDirectory()) {
			return SKIPPED.has(entry.name) ? [] : textFiles(full);
		}

		return /\.(tsx?|js|css|html|jsonc?)$|^\.env$/.test(entry.name) ? [full] : [];
	});
};

/** Width and height from a PNG's header */
const pngSize = (file: string): string => {
	const data = readFileSync(file);
	return `${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`;
};

describe('app name', () => {
	it('is Atmosdeck everywhere, never the old one', () => {
		const old = textFiles(APP)
			.map((file) => path.relative(APP, file).replaceAll(path.sep, '/'))
			.filter((file) => file !== SELF && /skeetdeck/i.test(readFileSync(path.join(APP, file), 'utf8')));

		expect(old).toEqual([]);
		expect(readFileSync(path.join(APP, 'desktop/.env'), 'utf8')).toMatch(/^VITE_BRAND_NAME=Atmosdeck\r?$/m);
		expect(webManifest).toMatchObject({ name: 'Atmosdeck', short_name: 'Atmosdeck' });
	});
});

describe('links', () => {
	it('never go to the original author’s pages, and the privacy policy is Atmosdeck’s own', () => {
		const old = textFiles(APP)
			.map((file) => path.relative(APP, file).replaceAll(path.sep, '/'))
			.filter((file) => file !== SELF && readFileSync(path.join(APP, file), 'utf8').includes('mary.my.id'));

		expect(old).toEqual([]);
		expect(readFileSync(path.join(APP, 'desktop/components/views/Onboarding.tsx'), 'utf8')).toContain(
			'href="https://atmosdeck.com/privacy"',
		);
	});
});

describe('web app manifest', () => {
	it('keeps its id, so that installed copies update', () => {
		expect(webManifest).toMatchObject({ id: '/?source=pwa', start_url: '/?source=pwa', scope: '/' });
	});

	it('declares icons that exist, at their real size', () => {
		const icons = webManifest.icons!;

		expect(icons.map((icon) => pngSize(path.join(PUBLIC, icon.src)))).toEqual(
			icons.map((icon) => icon.sizes),
		);
		expect(icons.filter((icon) => icon.purpose === 'maskable')).toHaveLength(2);
	});
});

describe('index.html', () => {
	it('links icons that exist', () => {
		const html = readFileSync(path.join(APP, 'desktop/index.html'), 'utf8');
		const hrefs = Array.from(
			html.matchAll(/<link rel="(?:icon|apple-touch-icon)" href="([^"]+)"/g),
			(m) => m[1],
		);

		expect(hrefs).toEqual(['/favicon.ico', '/favicon.svg', '/apple-touch-icon.png']);
		expect(hrefs.filter((href) => !existsSync(path.join(PUBLIC, href)))).toEqual([]);
	});
});
