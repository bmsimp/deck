import { existsSync, readFileSync, readdirSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// Deck's icons are Lucide, plus two from Tabler (bmsimp/deck#134, bmsimp/deck#141).
// These checks keep it that way: no Material icons come back, Lucide is imported
// per icon so the bundle only holds the icons in use, and the stroke width lives
// in one global CSS rule.

const APP = fileURLToPath(new URL('..', import.meta.url));

const sourceFiles = (dir: string): string[] => {
	const out: string[] = [];

	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === 'node_modules' || entry.name === 'dist') {
			continue;
		}

		const full = path.join(dir, entry.name);

		if (entry.isDirectory()) {
			out.push(...sourceFiles(full));
		} else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
			out.push(full);
		}
	}

	return out;
};

const IMPORT_RE = /^import\s+([\s\S]*?)\s+from\s+'([^']+)';?$/gm;

const imports = sourceFiles(APP).flatMap((file) => {
	const src = readFileSync(file, 'utf8');
	return Array.from(src.matchAll(IMPORT_RE), (m) => ({
		file: path.relative(APP, file).replaceAll(path.sep, '/'),
		clause: m[1],
		source: m[2],
	}));
});

describe('icons', () => {
	it('has no Material icons left', () => {
		expect(existsSync(path.join(APP, 'com/icons'))).toBe(false);

		const material = imports.filter((i) => /(^|\/)icons\/(_icon|baseline-|outline-)/.test(i.source));
		expect(material).toEqual([]);
	});

	it('imports Lucide one icon at a time', () => {
		const lucide = imports.filter((i) => i.source === 'lucide-solid' || i.source.startsWith('lucide-solid/'));
		expect(lucide.length).toBeGreaterThan(0);

		const wrong = lucide.filter(
			(i) => !/^lucide-solid\/icons\/[a-z0-9-]+$/.test(i.source) || !/^[A-Z]\w*Icon$/.test(i.clause),
		);
		expect(wrong).toEqual([]);
	});

	it('takes only the two icons Lucide lacks from Tabler, by name', () => {
		const tabler = imports.filter((i) => i.source.startsWith('@tabler/'));

		for (const i of tabler) {
			expect(i.source).toBe('@tabler/icons-solidjs');
			expect(i.clause).toMatch(/^\{[\s\w,]+\}$/);
		}

		const names = new Set(
			tabler.flatMap((i) =>
				i.clause
					.replace(/[{}\s]/g, '')
					.split(',')
					.filter(Boolean),
			),
		);
		// gif and users-minus, decided in bmsimp/deck#134. users-minus was for the
		// group-off icon, which nothing uses today.
		expect(names.has('IconGif')).toBe(true);
		expect([...names].filter((name) => name !== 'IconGif' && name !== 'IconUsersMinus')).toEqual([]);
	});

	it('sets the stroke width for both libraries in one global rule', () => {
		const css = readFileSync(path.join(APP, 'com/styles/theme.css'), 'utf8');

		const strokeRules = Array.from(css.matchAll(/([^{}]+)\{[^}]*stroke-width:\s*([^;]+);/g), (m) => ({
			selector: m[1]
				.replace(/\/\*[\s\S]*?\*\//g, '')
				.replace(/\s+/g, ' ')
				.trim(),
			value: m[2].trim(),
		}));

		expect(strokeRules).toEqual([{ selector: 'svg.lucide, svg.tabler-icon', value: '2' }]);

		// No call site sets its own stroke width
		const perIcon = sourceFiles(APP).filter((file) =>
			/\bstrokeWidth=|\bstroke-\[/.test(readFileSync(file, 'utf8')),
		);
		expect(perIcon).toEqual([]);
	});
});
