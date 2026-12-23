import { describe, expect, it } from 'vitest';

import { resolveTheme } from './theme';

describe('resolveTheme', () => {
	it('uses Light when the colour mode is Light, whatever the system says', () => {
		expect(
			resolveTheme({ look: 'bluesky', theme: 'light', darkTheme: 'dark', accent: 'bluesky' }, true),
		).toEqual({
			palette: 'light',
			accent: 'bluesky',
			isDark: false,
		});
	});

	it('uses the chosen dark theme when the colour mode is Dark', () => {
		expect(
			resolveTheme({ look: 'bluesky', theme: 'dark', darkTheme: 'dim', accent: 'violet' }, false),
		).toEqual({
			palette: 'dim',
			accent: 'violet',
			isDark: true,
		});
		expect(
			resolveTheme({ look: 'bluesky', theme: 'dark', darkTheme: 'dark', accent: 'violet' }, false),
		).toEqual({
			palette: 'dark',
			accent: 'violet',
			isDark: true,
		});
	});

	it('follows the system into Light or the chosen dark theme when the colour mode is System', () => {
		const prefs = { look: 'bluesky', theme: 'auto', darkTheme: 'dim', accent: 'green' } as const;

		expect(resolveTheme(prefs, false)).toEqual({ palette: 'light', accent: 'green', isDark: false });
		expect(resolveTheme(prefs, true)).toEqual({ palette: 'dim', accent: 'green', isDark: true });
	});

	it('uses Golden hour unless another theme was chosen, and ignores the Bluesky dark theme and accent', () => {
		const prefs = { theme: 'auto', darkTheme: 'dark', accent: 'violet' } as const;

		expect(resolveTheme(prefs, false)).toEqual({ palette: 'golden-light', accent: 'amber', isDark: false });
		expect(resolveTheme(prefs, true)).toEqual({ palette: 'golden-dark', accent: 'amber', isDark: true });
		expect(resolveTheme({ ...prefs, look: 'golden-hour', theme: 'light' }, true).palette).toBe(
			'golden-light',
		);
	});

	it('gives back the chosen dark theme and accent when switching to Bluesky', () => {
		const prefs = { theme: 'dark', darkTheme: 'dark', accent: 'violet' } as const;

		expect(resolveTheme({ ...prefs, look: 'bluesky' }, false)).toEqual({
			palette: 'dark',
			accent: 'violet',
			isDark: true,
		});
	});
});
