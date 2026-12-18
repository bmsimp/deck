/**
 * Font size and density: each an app setting that a column can override
 * (bmsimp/deck#135, bmsimp/deck#139). A column without its own value follows
 * the app setting, shown as "Same as app".
 */

/** Font size scales text only, never spacing, avatars or icons. */
export const FONT_SIZES = ['smaller', 'default', 'larger'] as const;
export type FontSize = (typeof FONT_SIZES)[number];

/** Bluesky's multipliers, so post text is about 14, 15 or 16px. */
export const FONT_SCALES: Record<FontSize, number> = {
	smaller: 0.9375,
	default: 1,
	larger: 1.0625,
};

/** Density changes spacing and avatar sizes only, never text. */
export const DENSITIES = ['comfortable', 'compact'] as const;
export type Density = (typeof DENSITIES)[number];

/**
 * Optional so existing settings and columns need no migration. Missing in the
 * app settings is the default; missing in a column is "Same as app".
 */
export interface ColumnOverrides {
	fontSize?: FontSize;
	density?: Density;
}

export const resolveFontSize = (column: ColumnOverrides, app: ColumnOverrides): FontSize => {
	return column.fontSize ?? app.fontSize ?? 'default';
};

export const resolveDensity = (column: ColumnOverrides, app: ColumnOverrides): Density => {
	return column.density ?? app.density ?? 'comfortable';
};
