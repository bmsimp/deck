import { createRoot, createSignal } from 'solid-js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createDebouncedValue } from './hooks';

// Node gets the server build, where effects don't run.
// @ts-expect-error: no types for this path
vi.mock('solid-js', () => import('solid-js/dist/solid.js'));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const setup = () => {
	return createRoot((dispose) => {
		const [value, setValue] = createSignal('');
		return { setValue, debounced: createDebouncedValue(() => value().trim(), 500), dispose };
	});
};

it('waits for typing to stop', () => {
	const { setValue, debounced, dispose } = setup();

	setValue('c');
	vi.advanceTimersByTime(400);
	setValue('cat');
	vi.advanceTimersByTime(400);
	expect(debounced()).toBe('');

	vi.advanceTimersByTime(100);
	expect(debounced()).toBe('cat');
	dispose();
});

it('still updates if the input changes without changing the value', () => {
	const { setValue, debounced, dispose } = setup();

	setValue('cat');
	vi.advanceTimersByTime(200);
	setValue('cat ');
	vi.advanceTimersByTime(500);

	expect(debounced()).toBe('cat');
	dispose();
});
