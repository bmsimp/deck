const long = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', { notation: 'compact' });

export const formatCompact = (value: number) => {
	if (value < 1_000) {
		return '' + value;
	}

	if (value < 100_000) {
		return long.format(value);
	}

	return compact.format(value);
};

const countOneDecimal = new Intl.NumberFormat('en-US', {
	notation: 'compact',
	maximumFractionDigits: 1,
	roundingMode: 'trunc',
});
const countNoDecimal = new Intl.NumberFormat('en-US', {
	notation: 'compact',
	maximumFractionDigits: 0,
	roundingMode: 'trunc',
});

/**
 * Bluesky's count format: `999`, `1.2K`, `9.9K`, `12K`, `1.5M`. Compact and
 * truncated, with one decimal while the short number is below 10. Empty at 0,
 * so a count of nothing isn't shown.
 */
export const formatCount = (value: number): string => {
	if (value <= 0) {
		return '';
	}

	const withDecimal = countOneDecimal.format(value);
	return parseFloat(withDecimal) < 10 ? withDecimal : countNoDecimal.format(value);
};

export const formatLong = (value: number) => {
	if (value < 1_000) {
		return '' + value;
	}

	return long.format(value);
};
