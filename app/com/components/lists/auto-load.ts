import { createEffect, onCleanup } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import type { InfiniteData, QueryClient, QueryKey } from '@mary/solid-query';

import {
	applyNotificationsUpdate,
	fetchNotificationsUpdate,
	getNotificationsKey,
} from '~/api/queries/get-notifications';
import {
	type TimelineParams,
	applyTimelineUpdate,
	fetchTimelineUpdate,
	getTimelineKey,
} from '~/api/queries/get-timeline';

import { findScrollParent, holdScrollPosition, isAtTop, isNearTop } from '~/utils/scroll';

import { getTimelineQueryMeta } from '../../globals/shared';

/** How often a column checks for new items while the page is visible */
const AUTO_LOAD_INTERVAL = 30_000;
/** ... and while it's hidden */
const AUTO_LOAD_HIDDEN_INTERVAL = 5 * 60_000;

type TimelineKey = ReturnType<typeof getTimelineKey>;

/** Each open column's check, to run one right away */
const checks = new Set<{ key: QueryKey; check: () => void }>();

/** Whether a column's key is a post column's, to narrow `autoLoadNow`'s keys */
export const isTimelineKey = (key: QueryKey): key is TimelineKey => key[0] === 'getTimeline';

/** Has the open columns that match check for new items now, instead of at their next turn */
export const autoLoadNow = (predicate: (key: QueryKey) => boolean): void => {
	for (const entry of checks) {
		if (predicate(entry.key)) {
			entry.check();
		}
	}
};

/** What applying a check's result does to the column's data */
export type AutoLoadChange<P> =
	| { type: 'none' }
	| { type: 'newer'; data: InfiniteData<P> }
	/** Too much is new: a fresh first page, taken in only once the column is back at the top */
	| { type: 'gap'; data: InfiniteData<P> };

export interface AutoLoadOptions<K extends QueryKey, P, U> {
	queryClient: QueryClient;
	key: () => K;
	/** Checks for items newer than the column's top one */
	fetch: (key: K, data: InfiniteData<P>, signal: AbortSignal) => Promise<U>;
	/** Puts what a check found above what the column holds now */
	apply: (data: InfiniteData<P>, update: U) => AutoLoadChange<P>;
	/** The element whose children are the column's items */
	container: () => HTMLElement | undefined;
}

/**
 * Auto-load: the column takes in items newer than its top one by itself. New
 * items show up in view when the column is all the way at the top; anywhere
 * else, they go above the item being read without moving it.
 */
export const createAutoLoad = <K extends QueryKey, P, U>(opts: AutoLoadOptions<K, P, U>): void => {
	const { queryClient } = opts;

	createEffect(() => {
		const key = opts.key();
		const fetchUpdate = opts.fetch;
		const applyUpdate = opts.apply;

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
			const data = queryClient.getQueryData<InfiniteData<P>>(key);

			if (data && !isBusy()) {
				try {
					const update = await fetchUpdate(key, data, signal);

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

		const apply = (update: U) => {
			const data = queryClient.getQueryData<InfiniteData<P>>(key);
			if (!data || isBusy()) {
				return;
			}

			const change = applyUpdate(data, update);
			if (change.type === 'none') {
				return;
			}

			const container = opts.container();
			scroller = container && findScrollParent(container);

			const atTop = !scroller || isAtTop(scroller);

			// A gap replaces the whole column, so it's taken in only near the top,
			// where the column still looks like it's at the top
			if (change.type === 'gap' && scroller && !isNearTop(scroller)) {
				pendingGap = true;
				return;
			}

			pendingGap = false;

			const restoreScroll = scroller && container && holdScrollPosition(scroller, container, atTop);

			// The query updates the DOM before this returns
			queryClient.setQueryData<InfiniteData<P>>(key, change.data);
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

export interface TimelineAutoLoadOptions {
	queryClient: QueryClient;
	uid: () => Did;
	params: () => TimelineParams;
	/** The element whose children are the column's posts */
	container: () => HTMLElement | undefined;
}

/** Auto-load for a post column */
export const createTimelineAutoLoad = (opts: TimelineAutoLoadOptions): void => {
	createAutoLoad({
		queryClient: opts.queryClient,
		key: () => getTimelineKey(opts.uid(), opts.params()),
		fetch: (key, data, signal) => {
			return fetchTimelineUpdate(key, data, { signal, meta: getTimelineQueryMeta(key[1]) });
		},
		apply: applyTimelineUpdate,
		container: opts.container,
	});
};

export interface NotificationsAutoLoadOptions {
	queryClient: QueryClient;
	uid: () => Did;
	/** The element whose children are the column's notifications */
	container: () => HTMLElement | undefined;
}

/** Auto-load for a Notifications column. It never marks anything as read. */
export const createNotificationsAutoLoad = (opts: NotificationsAutoLoadOptions): void => {
	createAutoLoad({
		queryClient: opts.queryClient,
		key: () => getNotificationsKey(opts.uid()),
		fetch: (key, _data, signal) => fetchNotificationsUpdate(key, { signal }),
		apply: applyNotificationsUpdate,
		container: opts.container,
	});
};
