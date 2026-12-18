/**
 * Font size (bmsimp/deck#135) scales text only. Deck's spacing is in rem, so
 * the root font size can't change: every type size is multiplied by
 * `--font-scale` instead. It's set on <html> for the app setting and on each
 * column for its own, see theme.css.
 */

const SCALE = 'var(--font-scale, 1)';

/** A unitless line height is already relative to the text size. */
const isUnitless = (value) => /^[\d.]+$/.test(value);

/** @param {string} size */
export const scaleSize = (size) => `calc(${size} * ${SCALE})`;

/** Line heights round to whole px, as Bluesky's do. @param {string} height */
export const scaleLineHeight = (height) => {
	return isUnitless(height) ? height : `round(calc(${height} * ${SCALE}), 1px)`;
};

/**
 * Tailwind's `fontSize` theme, scaled. A value is a size, `[size, lineHeight]`
 * or `[size, { lineHeight, ... }]`.
 */
export const scaleFontSizes = (sizes) => {
	return Object.fromEntries(
		Object.entries(sizes).map(([name, value]) => {
			if (!Array.isArray(value)) {
				return [name, scaleSize(value)];
			}

			const [size, extra] = value;

			if (typeof extra === 'string') {
				return [name, [scaleSize(size), scaleLineHeight(extra)]];
			}

			const next = { ...extra };
			if (next.lineHeight !== undefined) {
				next.lineHeight = scaleLineHeight(next.lineHeight);
			}

			return [name, [scaleSize(size), next]];
		}),
	);
};

/** Tailwind's `lineHeight` theme, scaled. */
export const scaleLineHeights = (heights) => {
	return Object.fromEntries(Object.entries(heights).map(([name, value]) => [name, scaleLineHeight(value)]));
};
