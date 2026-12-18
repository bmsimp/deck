/** Color mode: `auto` is System, which follows the OS. */
export type ColorMode = 'auto' | 'dark' | 'light';

/** Dark theme: which palette a dark colour mode uses. */
export const DARK_THEMES = ['dim', 'dark'] as const;
export type DarkTheme = (typeof DARK_THEMES)[number];

export const ACCENTS = ['bluesky', 'classic', 'violet', 'green', 'orange', 'pink'] as const;
export type Accent = (typeof ACCENTS)[number];

export interface ThemePreferences {
	/** Color mode, stored as `theme` for older versions of the app */
	theme: ColorMode;
	darkTheme: DarkTheme;
	accent: Accent;
}

export interface ResolvedTheme {
	/** The palette shown, which goes in `data-theme` on <html> */
	palette: 'light' | DarkTheme;
	/** Goes in `data-accent` on <html> */
	accent: Accent;
	/** Whether <html> gets `is-dark`, for Tailwind's `dark:` variant */
	isDark: boolean;
}

/** Which palette to show, from the device settings and whether the OS prefers dark. */
export const resolveTheme = (prefs: ThemePreferences, systemIsDark: boolean): ResolvedTheme => {
	const isDark = prefs.theme === 'auto' ? systemIsDark : prefs.theme === 'dark';

	return {
		palette: isDark ? prefs.darkTheme : 'light',
		accent: prefs.accent,
		isDark,
	};
};
