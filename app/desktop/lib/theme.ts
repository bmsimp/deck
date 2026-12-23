/** Color mode: `auto` is System, which follows the OS. */
export type ColorMode = 'auto' | 'dark' | 'light';

/** Theme: Atmosdeck's own colours, or Bluesky's, which have dark themes and accents to choose from. */
export const LOOKS = ['golden-hour', 'bluesky'] as const;
export type Look = (typeof LOOKS)[number];

export const DEFAULT_LOOK: Look = 'golden-hour';

/** Dark theme: which palette a dark colour mode uses in the Bluesky theme. */
export const DARK_THEMES = ['dim', 'dark'] as const;
export type DarkTheme = (typeof DARK_THEMES)[number];

export const ACCENTS = ['bluesky', 'classic', 'violet', 'green', 'orange', 'pink'] as const;
export type Accent = (typeof ACCENTS)[number];

export interface ThemePreferences {
	/** Color mode, stored as `theme` for older versions of the app */
	theme: ColorMode;
	/** Golden hour if unset */
	look?: Look;
	darkTheme: DarkTheme;
	accent: Accent;
}

export interface ResolvedTheme {
	/** The palette shown, which goes in `data-theme` on <html> */
	palette: 'golden-light' | 'golden-dark' | 'light' | DarkTheme;
	/** Goes in `data-accent` on <html>. Golden hour only has amber. */
	accent: Accent | 'amber';
	/** Whether <html> gets `is-dark`, for Tailwind's `dark:` variant */
	isDark: boolean;
}

/** Which palette to show, from the device settings and whether the OS prefers dark. */
export const resolveTheme = (prefs: ThemePreferences, systemIsDark: boolean): ResolvedTheme => {
	const isDark = prefs.theme === 'auto' ? systemIsDark : prefs.theme === 'dark';

	if ((prefs.look ?? DEFAULT_LOOK) === 'golden-hour') {
		return { palette: isDark ? 'golden-dark' : 'golden-light', accent: 'amber', isDark };
	}

	return {
		palette: isDark ? prefs.darkTheme : 'light',
		accent: prefs.accent,
		isDark,
	};
};
