import type { Accent, ColorMode, DarkTheme } from '../globals/settings';

export interface ThemePreferences {
	theme: ColorMode;
	darkTheme: DarkTheme;
	accent: Accent;
}

export interface ResolvedTheme {
	/** Goes in `data-theme` on <html> */
	theme: 'light' | DarkTheme;
	/** Goes in `data-accent` on <html> */
	accent: Accent;
	/** Whether <html> gets `is-dark`, for Tailwind's `dark:` variant */
	isDark: boolean;
}

/** Which palette to show, from the device settings and whether the OS prefers dark. */
export const resolveTheme = (prefs: ThemePreferences, systemIsDark: boolean): ResolvedTheme => {
	const isDark = prefs.theme === 'auto' ? systemIsDark : prefs.theme === 'dark';

	return {
		theme: isDark ? prefs.darkTheme : 'light',
		accent: prefs.accent,
		isDark,
	};
};
