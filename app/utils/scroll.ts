/** How far down a column can be scrolled and still count as at the top, in rem */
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

/** Whether the scroller is within the threshold of its top, as PaneBody's "Scroll to top" button judges it */
export const isNearTop = (scroller: HTMLElement): boolean => {
	const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
	return scroller.scrollTop < SCROLL_TOP_THRESHOLD_REM * rem;
};

/**
 * Keeps what's in view where it is while `container`'s children above it change.
 * Call it before the change, and the function it returns once the DOM has changed.
 *
 * Browsers' own scroll anchoring is turned off meanwhile: Safari lacks it, and
 * at the top of a column it would push the new posts out of view.
 */
export const holdScrollPosition = (
	scroller: HTMLElement,
	container: HTMLElement,
	keepTop: boolean,
): (() => void) => {
	scroller.style.overflowAnchor = 'none';

	const restoreAnchoring = () => {
		requestAnimationFrame(() => {
			scroller.style.overflowAnchor = '';
		});
	};

	if (keepTop) {
		return restoreAnchoring;
	}

	// The item being read may be replaced, as when a notification group moves to
	// the top; then the next one in view holds still instead.
	const anchors = findVisible(scroller, container).map((el) => ({
		el: el,
		before: getContentOffset(scroller, el),
	}));

	return () => {
		const anchor = anchors.find(({ el }) => el.isConnected);

		if (anchor) {
			const delta = getContentOffset(scroller, anchor.el) - anchor.before;

			if (delta !== 0) {
				scroller.scrollTop += delta;
			}
		}

		restoreAnchoring();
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

/** Where the element sits in the scroller's content, which scrolling doesn't change */
const getContentOffset = (scroller: HTMLElement, el: HTMLElement): number => {
	return el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
};
