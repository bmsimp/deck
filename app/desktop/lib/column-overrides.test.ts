import { describe, expect, it } from 'vitest';

import { resolveDensity, resolveFontSize } from './column-overrides';

describe('resolveFontSize', () => {
	it('follows the app setting when the column has none', () => {
		expect(resolveFontSize({}, { fontSize: 'larger' })).toBe('larger');
		expect(resolveFontSize({ fontSize: undefined }, { fontSize: 'smaller' })).toBe('smaller');
	});

	it("uses the column's own size while it has one", () => {
		expect(resolveFontSize({ fontSize: 'smaller' }, { fontSize: 'larger' })).toBe('smaller');
		expect(resolveFontSize({ fontSize: 'default' }, { fontSize: 'larger' })).toBe('default');
	});

	it('is Default when neither the column nor the app has one', () => {
		expect(resolveFontSize({}, {})).toBe('default');
	});
});

describe('resolveDensity', () => {
	it('follows the app setting when the column has none', () => {
		expect(resolveDensity({}, { density: 'compact' })).toBe('compact');
	});

	it("uses the column's own density while it has one", () => {
		expect(resolveDensity({ density: 'comfortable' }, { density: 'compact' })).toBe('comfortable');
		expect(resolveDensity({ density: 'compact' }, { density: 'comfortable' })).toBe('compact');
	});

	it('is Comfortable when neither the column nor the app has one', () => {
		expect(resolveDensity({}, {})).toBe('comfortable');
	});
});
