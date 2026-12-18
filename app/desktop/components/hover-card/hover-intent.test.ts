import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createHoverIntent } from './hover-intent';

const setup = () => {
	const shown: (string | null)[] = [];
	const intent = createHoverIntent<string>({
		openDelay: 500,
		closeDelay: 200,
		onChange: (target) => shown.push(target),
	});

	return { intent, shown, current: () => shown.at(-1) ?? null };
};

describe('createHoverIntent', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('opens the card after the pointer rests on a trigger for 500ms', () => {
		const { intent, current } = setup();

		intent.enterTrigger('alice');
		vi.advanceTimersByTime(499);
		expect(current()).toBe(null);

		vi.advanceTimersByTime(1);
		expect(current()).toBe('alice');
	});

	it("doesn't open when the pointer leaves the trigger before the delay", () => {
		const { intent, shown } = setup();

		intent.enterTrigger('alice');
		vi.advanceTimersByTime(300);
		intent.leaveTrigger('alice');
		vi.advanceTimersByTime(1000);

		expect(shown).toEqual([]);
	});

	it('closes 200ms after the pointer leaves the trigger', () => {
		const { intent, current } = setup();

		intent.enterTrigger('alice');
		vi.advanceTimersByTime(500);
		intent.leaveTrigger('alice');

		vi.advanceTimersByTime(199);
		expect(current()).toBe('alice');
		vi.advanceTimersByTime(1);
		expect(current()).toBe(null);
	});

	it('stays open while the pointer moves from the trigger onto the card', () => {
		const { intent, current } = setup();

		intent.enterTrigger('alice');
		vi.advanceTimersByTime(500);
		intent.leaveTrigger('alice');
		vi.advanceTimersByTime(100);
		intent.enterCard();
		vi.advanceTimersByTime(1000);

		expect(current()).toBe('alice');

		intent.leaveCard();
		vi.advanceTimersByTime(200);
		expect(current()).toBe(null);
	});

	it('stays open when the pointer returns to the trigger', () => {
		const { intent, current } = setup();

		intent.enterTrigger('alice');
		vi.advanceTimersByTime(500);
		intent.leaveTrigger('alice');
		vi.advanceTimersByTime(100);
		intent.enterTrigger('alice');
		vi.advanceTimersByTime(1000);

		expect(current()).toBe('alice');
	});

	it('cancels a pending card and closes an open one when a mouse button is pressed', () => {
		const { intent, current, shown } = setup();

		intent.enterTrigger('alice');
		vi.advanceTimersByTime(300);
		intent.press();
		vi.advanceTimersByTime(1000);
		expect(shown).toEqual([]);

		intent.enterTrigger('bob');
		vi.advanceTimersByTime(500);
		expect(current()).toBe('bob');
		intent.press();
		expect(current()).toBe(null);
	});

	it('switches to another trigger after its own delay', () => {
		const { intent, current } = setup();

		intent.enterTrigger('alice');
		vi.advanceTimersByTime(500);
		intent.leaveTrigger('alice');
		intent.enterTrigger('bob');

		vi.advanceTimersByTime(200);
		expect(current()).toBe(null);
		vi.advanceTimersByTime(300);
		expect(current()).toBe('bob');
	});
});
