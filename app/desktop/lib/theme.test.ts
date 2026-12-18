import { describe, expect, it } from 'vitest';

import { resolveTheme } from './theme';

describe('resolveTheme', () => {
	it('uses Light when the colour mode is Light, whatever the system says', () => {
		expect(resolveTheme({ theme: 'light', darkTheme: 'dark', accent: 'bluesky' }, true)).toEqual({
			theme: 'light',
			accent: 'bluesky',
			isDark: false,
		});
	});

	it('uses the chosen dark theme when the colour mode is Dark', () => {
		expect(resolveTheme({ theme: 'dark', darkTheme: 'dim', accent: 'violet' }, false)).toEqual({
			theme: 'dim',
			accent: 'violet',
			isDark: true,
		});
		expect(resolveTheme({ theme: 'dark', darkTheme: 'dark', accent: 'violet' }, false)).toEqual({
			theme: 'dark',
			accent: 'violet',
			isDark: true,
		});
	});

	it('follows the system into Light or the chosen dark theme when the colour mode is System', () => {
		const prefs = { theme: 'auto', darkTheme: 'dim', accent: 'green' } as const;

		expect(resolveTheme(prefs, false)).toEqual({ theme: 'light', accent: 'green', isDark: false });
		expect(resolveTheme(prefs, true)).toEqual({ theme: 'dim', accent: 'green', isDark: true });
	});
});
