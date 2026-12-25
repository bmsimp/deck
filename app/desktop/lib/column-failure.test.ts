import { type JSX, Suspense, createComponent, createRoot, createSignal, lazy } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PANE_TYPE_SEARCH, type PaneType, labelizePaneType } from '../globals/panes';

import { ContainFailure, type Failure, describeFailure } from './column-failure';

// Node gets the server build, where nothing updates after the first render.
// @ts-expect-error: no types for this path
vi.mock('solid-js', () => import('solid-js/dist/solid.js'));

let log: ReturnType<typeof vi.spyOn>;

beforeEach(() => void (log = vi.spyOn(console, 'error').mockImplementation(() => {})));
afterEach(() => void vi.restoreAllMocks());

describe('describeFailure', () => {
	it.each([
		['Chrome', 'Failed to fetch dynamically imported module: https://example.com/assets/a.js'],
		['Firefox', 'error loading dynamically imported module: https://example.com/assets/a.js'],
		['Safari', 'Importing a module script failed.'],
		['Safari, given a page instead of code', `'text/html' is not a valid JavaScript MIME type.`],
	])('offers Reload when code fails to load in %s, without the raw error', (_browser, message) => {
		const failure = describeFailure(new TypeError(message));

		expect(failure.recovery).toBe('reload');
		expect(failure.message).not.toContain(message);
	});

	it('offers Reload when a stylesheet fails to load', () => {
		expect(describeFailure(new Error('Unable to preload CSS for /assets/a.css')).recovery).toBe('reload');
	});

	it.each([
		new TypeError(`Cannot read properties of undefined (reading 'uri')`),
		// A failed request, not failed code
		new TypeError('Failed to fetch'),
	])('offers Retry and says what went wrong for anything else', (error) => {
		const failure = describeFailure(error);

		expect(failure.recovery).toBe('retry');
		expect(failure.message).toContain(error.message);
	});
});

describe('ContainFailure', () => {
	interface Shown {
		failure: Failure;
		retry: () => void;
	}

	/** Two columns side by side, reading what each one shows */
	const setup = (content: () => unknown) => {
		return createRoot((dispose) => {
			const column = (render: () => unknown) => {
				return createComponent(ContainFailure, {
					fallback: (failure, retry) => ({ failure, retry }) as unknown as JSX.Element,
					get children() {
						return render() as JSX.Element;
					},
				}) as unknown as () => unknown;
			};

			const read = (value: unknown): unknown => (typeof value === 'function' ? read(value()) : value);

			const first = column(content);
			const second = column(() => 'neighbor');

			return { first: () => read(first), second: () => read(second), dispose };
		});
	};

	it('contains an error to its own column, and logs it', () => {
		const error = new Error('broken');
		const { first, second, dispose } = setup(() => {
			throw error;
		});

		expect(first()).toMatchObject({ failure: { recovery: 'retry' } });
		expect(second()).toBe('neighbor');
		expect(log).toHaveBeenCalledWith(expect.anything(), error);
		dispose();
	});

	it('contains an error thrown by a later update', () => {
		const [broken, setBroken] = createSignal(false);
		const { first, second, dispose } = setup(() => {
			if (broken()) {
				throw new Error('broken');
			}
			return 'content';
		});
		expect(first()).toBe('content');

		setBroken(true);
		expect(first()).toMatchObject({ failure: { recovery: 'retry' } });
		expect(second()).toBe('neighbor');
		dispose();
	});

	it('fails again on retry while the cause remains, and recovers once it is gone', () => {
		let broken = true;
		const { first, dispose } = setup(() => {
			if (broken) {
				throw new Error('broken');
			}
			return 'content';
		});

		(first() as Shown).retry();
		expect(first()).toMatchObject({ failure: { recovery: 'retry' } });
		expect(log).toHaveBeenCalledTimes(2);

		broken = false;
		(first() as Shown).retry();
		expect(first()).toBe('content');
		dispose();
	});

	it('replaces the spinner with Reload when the code of a column fails to load', async () => {
		const Column = lazy(() =>
			Promise.reject(new TypeError('Failed to fetch dynamically imported module: https://example.com/a.js')),
		);
		const { first, second, dispose } = setup(() =>
			createComponent(Suspense, {
				fallback: 'spinner',
				get children() {
					return createComponent(Column, {});
				},
			}),
		);
		expect(first()).toBe('spinner');

		await vi.waitFor(() => expect(first()).toMatchObject({ failure: { recovery: 'reload' } }));
		expect(second()).toBe('neighbor');
		dispose();
	});
});

describe('labelizePaneType', () => {
	it('names search columns and columns from a newer version', () => {
		expect(labelizePaneType(PANE_TYPE_SEARCH)).toBe('Search');
		expect(labelizePaneType('hologram' as PaneType)).toBe('Unknown column');
	});
});
