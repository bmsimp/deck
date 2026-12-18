import { describe, expect, it } from 'vitest';

import { formatCount } from './number';

describe('formatCount', () => {
	it('is empty at zero, so the count is hidden', () => {
		expect(formatCount(0)).toBe('');
	});

	it('shows small counts as they are', () => {
		expect(formatCount(1)).toBe('1');
		expect(formatCount(999)).toBe('999');
	});

	it('keeps one decimal while the short number is below 10', () => {
		expect(formatCount(1_000)).toBe('1K');
		expect(formatCount(1_234)).toBe('1.2K');
		expect(formatCount(9_999)).toBe('9.9K');
		expect(formatCount(1_500_000)).toBe('1.5M');
	});

	it('drops the decimal from 10 up', () => {
		expect(formatCount(10_000)).toBe('10K');
		expect(formatCount(12_345)).toBe('12K');
		expect(formatCount(999_999)).toBe('999K');
		expect(formatCount(12_500_000)).toBe('12M');
	});

	it('truncates instead of rounding', () => {
		expect(formatCount(1_299)).toBe('1.2K');
		expect(formatCount(19_999)).toBe('19K');
		expect(formatCount(999_950)).toBe('999K');
	});
});
