/** How far down a column can be scrolled and still count as near the top, as PaneBody's "Scroll to top" button judges it, in rem */
export const SCROLL_TOP_THRESHOLD_REM = 3.25;

/** The nearest ancestor that scrolls vertically */
export const findScrollParent = (node: HTMLElement): HTMLElement | undefined => {
	for (let el = node.parentElement; el; el = el.parentElement) {
		const overflow = getComputedStyle(el).overflowY;

		if (overflow === 'auto' || overflow === 'scroll') {
			return el;
		}
	}
};

/** Whether the scroller is within the threshold of its top */
export const isNearTop = (scroller: HTMLElement): boolean => {
	const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
	return scroller.scrollTop < SCROLL_TOP_THRESHOLD_REM * rem;
};

/** Whether the scroller is all the way at its top, the only place new items may push what's in view down */
export const isAtTop = (scroller: HTMLElement): boolean => {
	// Zoom can leave a fraction of a pixel
	return scroller.scrollTop < 1;
};

/**
 * Keeps what's in view where it is while `container`'s children above it change.
 * Call it before the change, and the function it returns once the DOM has changed.
 *
 * The browser's own scroll anchoring gets the first go: it keeps a scroll
 * that's under way going, which setting `scrollTop` would cut short or set
 * back. Where it falls short (Safari lacks it, Firefox gives up on a scroller
 * that's had too many adjustments, the item being read is replaced), the item
 * in view is put back where it was by hand. At the top of the column, anchoring
 * is turned off so the new items show up in view.
 */
export const holdScrollPosition = (
	scroller: HTMLElement,
	container: HTMLElement,
	keepTop: boolean,
): (() => void) => {
	const restoreAnchoring = () => {
		requestAnimationFrame(() => {
			scroller.style.overflowAnchor = '';
		});
	};

	if (keepTop) {
		scroller.style.overflowAnchor = 'none';

		return () => {
			// Lays the column out now, while anchoring is off; the frame's own layout
			// would come after the anchoring is turned back on
			void scroller.scrollHeight;
			restoreAnchoring();
		};
	}

	// An earlier update's may not have been turned back on yet
	scroller.style.overflowAnchor = '';

	// If the item being read is replaced, the next one in view holds still instead.
	const anchors = findVisible(scroller, container).map((el) => ({
		el: el,
		before: getViewOffset(scroller, el),
	}));

	return () => {
		const anchor = anchors.find(({ el }) => el.isConnected);
		if (!anchor) {
			return;
		}

		// Measuring lays the column out, which is when Chrome and Firefox anchor.
		// Under a pixel is left alone, as anchoring can leave a fraction of one.
		const drift = getViewOffset(scroller, anchor.el) - anchor.before;

		if (Math.abs(drift) >= 1) {
			// So the browser doesn't also anchor at its next layout
			scroller.style.overflowAnchor = 'none';
			scroller.scrollTop += drift;
			restoreAnchoring();
		}
	};
};

/** The container's children that are at least partly in view, top first */
const findVisible = (scroller: HTMLElement, container: HTMLElement): HTMLElement[] => {
	const { top, bottom } = scroller.getBoundingClientRect();
	const visible: HTMLElement[] = [];

	for (const child of container.children) {
		const rect = child.getBoundingClientRect();

		if (rect.top >= bottom) {
			break;
		}

		if (rect.bottom > top) {
			visible.push(child as HTMLElement);
		}
	}

	return visible;
};

/** Where the element sits in the scroller's view */
const getViewOffset = (scroller: HTMLElement, el: HTMLElement): number => {
	return el.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
};
