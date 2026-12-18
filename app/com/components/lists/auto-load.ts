import { createEffect, onCleanup } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import type { InfiniteData, QueryClient } from '@mary/solid-query';

import {
	type TimelinePage,
	type TimelineParams,
	type TimelineUpdate,
	applyTimelineUpdate,
	fetchTimelineUpdate,
	getTimelineKey,
} from '~/api/queries/get-timeline';

import { findScrollParent, holdScrollPosition, isNearTop } from '~/utils/scroll';

import { getTimelineQueryMeta } from '../../globals/shared';

/** How often a column checks for new posts while the page is visible */
const AUTO_LOAD_INTERVAL = 30_000;
/** ... and while it's hidden */
const AUTO_LOAD_HIDDEN_INTERVAL = 5 * 60_000;

type TimelineKey = ReturnType<typeof getTimelineKey>;

/** Each open column's check, to run one right away */
const checks = new Set<{ key: TimelineKey; check: () => void }>();

/** Has the open columns that match check for new posts now, instead of at their next turn */
export const autoLoadNow = (predicate: (key: TimelineKey) => boolean): void => {
	for (const entry of checks) {
		if (predicate(entry.key)) {
			entry.check();
		}
	}
};

export interface TimelineAutoLoadOptions {
	queryClient: QueryClient;
	uid: () => Did;
	params: () => TimelineParams;
	/** The element whose children are the column's posts */
	container: () => HTMLElement | undefined;
}

/**
 * Auto-load: the column takes in posts newer than its top one by itself. New
 * posts show up in view at the top of the column; further down, they go above
 * the post being read without moving it.
 */
export const createTimelineAutoLoad = (opts: TimelineAutoLoadOptions): void => {
	const { queryClient } = opts;

	createEffect(() => {
		const uid = opts.uid();
		const params = opts.params();
		const key = getTimelineKey(uid, params);

		let timer: ReturnType<typeof setTimeout> | undefined;
		let controller: AbortController | undefined;
		let lastCheck = Date.now();
		/** A gap was found while scrolled down, to be dealt with back at the top */
		let pendingGap = false;
		let scroller: HTMLElement | undefined;

		/** Loading pages replaces the data with what it started from plus the new page */
		const isBusy = () => queryClient.getQueryState(key)?.fetchStatus === 'fetching';

		const schedule = () => {
			clearTimeout(timer);

			const delay = document.hidden ? AUTO_LOAD_HIDDEN_INTERVAL : AUTO_LOAD_INTERVAL;
			timer = setTimeout(check, Math.max(0, lastCheck + delay - Date.now()));
		};

		const check = async () => {
			clearTimeout(timer);
			controller?.abort();

			lastCheck = Date.now();

			const signal = (controller = new AbortController()).signal;
			const data = queryClient.getQueryData<InfiniteData<TimelinePage>>(key);

			if (data && !isBusy()) {
				try {
					const update = await fetchTimelineUpdate(key, data, {
						signal: signal,
						meta: getTimelineQueryMeta(uid),
					});

					if (!signal.aborted) {
						apply(update);
					}
				} catch {
					// The next check tries again
				}
			}

			if (!signal.aborted) {
				schedule();
			}
		};

		const apply = (update: TimelineUpdate) => {
			const data = queryClient.getQueryData<InfiniteData<TimelinePage>>(key);
			if (!data || isBusy()) {
				return;
			}

			const change = applyTimelineUpdate(data, update);
			if (change.type === 'none') {
				return;
			}

			const container = opts.container();
			scroller = container && findScrollParent(container);

			const atTop = !scroller || isNearTop(scroller);

			if (change.type === 'gap' && !atTop) {
				pendingGap = true;
				return;
			}

			pendingGap = false;

			const restoreScroll = scroller && container && holdScrollPosition(scroller, container, atTop);

			// The query updates the DOM before this returns
			queryClient.setQueryData(key, change.data);
			restoreScroll?.();
		};

		const onScroll = () => {
			if (pendingGap && scroller && isNearTop(scroller)) {
				pendingGap = false;
				check();
			}
		};

		const onVisibilityChange = () => {
			schedule();
		};

		const container = opts.container();
		const scrollTarget = (scroller = container && findScrollParent(container));

		const entry = { key, check };
		checks.add(entry);

		scrollTarget?.addEventListener('scroll', onScroll, { passive: true });
		document.addEventListener('visibilitychange', onVisibilityChange);
		schedule();

		onCleanup(() => {
			checks.delete(entry);
			clearTimeout(timer);
			controller?.abort();

			scrollTarget?.removeEventListener('scroll', onScroll);
			document.removeEventListener('visibilitychange', onVisibilityChange);
		});
	});
};
