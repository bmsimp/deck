import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { holdScrollPosition, isAtTop } from './scroll';

type Anchoring = 'native' | 'none';

/**
 * A column of items stacked top to bottom, with a viewport onto it. With
 * `native` anchoring, it does what browsers do: on the layout after content
 * changes, it moves the scroll position to keep the first item in view still,
 * unless `overflow-anchor` is `none`.
 */
const createColumn = (heights: number[], scrollTop: number, anchoring: Anchoring) => {
	const viewport = 500;
	const items: { el: HTMLElement & { isConnected: boolean }; height: number }[] = [];

	/** What the browser anchors to at the next layout, and where it was in view */
	let pending: { el: HTMLElement; top: number } | undefined;

	const container = {
		get children() {
			return items.filter((item) => item.el.isConnected).map((item) => item.el);
		},
	} as unknown as HTMLElement;

	const scroller = {
		scrollTop: scrollTop,
		style: { overflowAnchor: '' },
		getBoundingClientRect: () => ({ top: 0, bottom: viewport }),
		get scrollHeight() {
			layout();
			return items.reduce((sum, item) => sum + item.height, 0);
		},
	} as unknown as HTMLElement;

	const offsetOf = (target: HTMLElement) => {
		let offset = 0;
		for (const item of items) {
			if (item.el === target) {
				return offset;
			}
			if (item.el.isConnected) {
				offset += item.height;
			}
		}
		throw new Error('not in the column');
	};

	const layout = () => {
		const anchor = pending;
		pending = undefined;

		if (anchor && anchor.el.isConnected && scroller.style.overflowAnchor !== 'none') {
			scroller.scrollTop += offsetOf(anchor.el) - scroller.scrollTop - anchor.top;
		}
	};

	const viewTop = (el: HTMLElement) => {
		layout();
		return offsetOf(el) - scroller.scrollTop;
	};

	const createItem = (height: number) => {
		const el = {
			isConnected: true,
			getBoundingClientRect: () => {
				const top = viewTop(el);
				return { top, bottom: top + height };
			},
		} as unknown as HTMLElement & { isConnected: boolean };
		return { el, height };
	};

	const firstInView = () => {
		return items.find((item) => {
			if (!item.el.isConnected) {
				return false;
			}
			const top = offsetOf(item.el) - scroller.scrollTop;
			return top + item.height > 0 && top < viewport;
		})!.el;
	};

	items.push(...heights.map(createItem));

	return {
		scroller,
		container,
		items,
		/** Puts new items above all the others, as a DOM change does */
		prepend: (...heights: number[]) => {
			if (anchoring === 'native' && !pending) {
				const el = firstInView();
				pending = { el, top: offsetOf(el) - scroller.scrollTop };
			}
			items.unshift(...heights.map(createItem));
		},
		/** Where the item sits in view */
		viewTop: (idx: number) => viewTop(items[idx].el),
	};
};

let frames: (() => void)[] = [];

beforeEach(() => {
	frames = [];
	vi.stubGlobal('requestAnimationFrame', (cb: () => void) => frames.push(cb));
});

afterEach(() => {
	vi.unstubAllGlobals();
});

const nextFrame = () => {
	const queued = frames;
	frames = [];
	queued.forEach((cb) => cb());
};

describe('isAtTop', () => {
	it('is only true all the way at the top', () => {
		expect(isAtTop({ scrollTop: 0 } as HTMLElement)).toBe(true);
		expect(isAtTop({ scrollTop: 0.4 } as HTMLElement)).toBe(true);
		expect(isAtTop({ scrollTop: 20 } as HTMLElement)).toBe(false);
	});
});

describe('holdScrollPosition', () => {
	it("leaves the item being read to the browser's own anchoring, without setting the scroll position", () => {
		const column = createColumn([100, 100, 100, 100, 100, 100], 150, 'native');
		const before = column.viewTop(1);
		const set = vi.fn();

		const restore = holdScrollPosition(column.scroller, column.container, false);
		column.prepend(100, 100);

		// Setting scrollTop by hand would cut short a scroll that's under way
		let scrollTop = column.scroller.scrollTop;
		Object.defineProperty(column.scroller, 'scrollTop', {
			get: () => scrollTop,
			set: (value: number) => {
				// The browser's own anchoring goes through here too, during layout
				if (column.scroller.style.overflowAnchor === 'none') {
					set(value);
				}
				scrollTop = value;
			},
		});
		restore();

		expect(column.viewTop(3)).toBe(before);
		expect(set).not.toHaveBeenCalled();
		expect(column.scroller.style.overflowAnchor).toBe('');
	});

	it('holds the item being read still by hand where the browser lacks anchoring', () => {
		const column = createColumn([100, 100, 100, 100, 100, 100], 150, 'none');
		const before = column.viewTop(1);

		const restore = holdScrollPosition(column.scroller, column.container, false);
		column.prepend(100, 100);
		restore();
		nextFrame();

		expect(column.viewTop(3)).toBe(before);
		expect(column.scroller.style.overflowAnchor).toBe('');
	});

	it('holds the next item in view still when the one being read is replaced', () => {
		const column = createColumn([100, 100, 100, 100, 100, 100], 150, 'native');
		const before = column.viewTop(2);

		const restore = holdScrollPosition(column.scroller, column.container, false);
		column.items[1].el.isConnected = false;
		column.prepend(100, 100);
		restore();
		nextFrame();

		expect(column.viewTop(4)).toBe(before);
	});

	it('holds the item being read still while anchoring is still off from an update at the top', () => {
		const column = createColumn([100, 100, 100, 100, 100, 100], 0, 'native');

		holdScrollPosition(column.scroller, column.container, true);
		column.prepend(100);

		column.scroller.scrollTop = 150;
		const before = column.viewTop(2);

		const restore = holdScrollPosition(column.scroller, column.container, false);
		column.prepend(100, 100);
		restore();
		nextFrame();

		expect(column.viewTop(4)).toBe(before);
	});

	it('lets new items show up in view at the top of the column', () => {
		const column = createColumn([100, 100, 100], 0, 'native');

		const restore = holdScrollPosition(column.scroller, column.container, true);
		const anchoring = column.scroller.style.overflowAnchor;
		column.prepend(100);
		restore();

		// The browser lays the column out after the frame's callbacks
		nextFrame();

		expect(anchoring).toBe('none');
		expect(column.viewTop(0)).toBe(0);
		expect(column.scroller.style.overflowAnchor).toBe('');
	});
});
