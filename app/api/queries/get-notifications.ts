import type { AppBskyNotificationListNotifications } from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import type { InfiniteData, QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import {
	type NotificationSlice,
	type NotificationType,
	createNotificationSlices,
} from '../models/notifications';
import { wrapInfiniteQuery } from '../utils/query';

// These bits are persisted in each notifications pane's `mask`, so existing
// bits must never be renumbered; new reasons get appended at the end.
export const FILTER_FOLLOWS = 1 << 0;
export const FILTER_LIKES = 1 << 1;
export const FILTER_MENTIONS = 1 << 2;
export const FILTER_QUOTES = 1 << 3;
export const FILTER_REPLIES = 1 << 4;
export const FILTER_REPOSTS = 1 << 5;
export const FILTER_STARTERPACK_JOINS = 1 << 6;
export const FILTER_VERIFIED = 1 << 7;
export const FILTER_UNVERIFIED = 1 << 8;
export const FILTER_LIKES_VIA_REPOSTS = 1 << 9;
export const FILTER_REPOSTS_VIA_REPOSTS = 1 << 10;
export const FILTER_SUBSCRIBED_POSTS = 1 << 11;
export const FILTER_CONTACT_MATCHES = 1 << 12;
export const FILTER_ALL =
	FILTER_FOLLOWS |
	FILTER_LIKES |
	FILTER_MENTIONS |
	FILTER_QUOTES |
	FILTER_REPLIES |
	FILTER_REPOSTS |
	FILTER_STARTERPACK_JOINS |
	FILTER_VERIFIED |
	FILTER_UNVERIFIED |
	FILTER_LIKES_VIA_REPOSTS |
	FILTER_REPOSTS_VIA_REPOSTS |
	FILTER_SUBSCRIBED_POSTS |
	FILTER_CONTACT_MATCHES;

export const REASONS: Record<NotificationType, number> = {
	follow: FILTER_FOLLOWS,
	like: FILTER_LIKES,
	mention: FILTER_MENTIONS,
	quote: FILTER_QUOTES,
	reply: FILTER_REPLIES,
	repost: FILTER_REPOSTS,
	'starterpack-joined': FILTER_STARTERPACK_JOINS,
	verified: FILTER_VERIFIED,
	unverified: FILTER_UNVERIFIED,
	'like-via-repost': FILTER_LIKES_VIA_REPOSTS,
	'repost-via-repost': FILTER_REPOSTS_VIA_REPOSTS,
	'subscribed-post': FILTER_SUBSCRIBED_POSTS,
	'contact-match': FILTER_CONTACT_MATCHES,
};

/** Drops slices whose reason is filtered out by a pane's `mask` */
export const filterNotificationSlices = (slices: NotificationSlice[], mask: number): NotificationSlice[] => {
	return slices.filter((slice) => {
		const flag = REASONS[slice.type];
		return flag !== undefined && (flag & mask) === 0;
	});
};

type Notification = AppBskyNotificationListNotifications.Notification;

/**
 * Identifies a notification by its URI and reason. Not its CID, which changes
 * when the post is edited, and not its URI alone, which notifications can share:
 * `unverified` has the URI of the `verified` it undoes.
 */
const getNotificationId = (notif: Notification) => {
	return `${notif.reason} ${notif.uri}`;
};

export interface NotificationsPage {
	cursor: string | undefined;
	/** What the server listed, newest first, for auto-load to regroup with and find its place in */
	notifications: Notification[];
	slices: NotificationSlice[];
	/** When the newest notification was indexed, for marking the column as read */
	date: string | undefined;
}

export const getNotificationsKey = (uid: Did, limit: number = 30) => {
	return ['getNotifications', uid, limit] as const;
};

const fetchPage = async (
	key: ReturnType<typeof getNotificationsKey>,
	cursor: string | undefined,
	signal: AbortSignal,
): Promise<NotificationsPage> => {
	const [, uid, limit] = key;

	const agent = await multiagent.connect(uid);

	const data = await ok(
		agent.rpc.get('app.bsky.notification.listNotifications', {
			signal: signal,
			params: {
				cursor: cursor,
				limit: limit,
			},
		}),
	);

	return createPage(data.cursor, data.notifications);
};

const createPage = (
	cursor: string | undefined,
	notifications: Notification[],
	previous?: NotificationSlice[],
): NotificationsPage => {
	return {
		cursor: cursor,
		notifications: notifications,
		slices: keepUnchangedSlices(createNotificationSlices(notifications), previous),
		date: notifications.length > 0 ? notifications[0].indexedAt : undefined,
	};
};

export const getNotifications = wrapInfiniteQuery(
	async (ctx: QC<ReturnType<typeof getNotificationsKey>, string | undefined>) => {
		return fetchPage(ctx.queryKey, ctx.pageParam, ctx.signal);
	},
);

//// Auto-load

/** What a check for new notifications got back: a fresh first page */
export type NotificationsUpdate = NotificationsPage;

export type NotificationsChange =
	| { type: 'none' }
	/** New notifications went on top, regrouped with the first page */
	| { type: 'newer'; data: InfiniteData<NotificationsPage> }
	/** More is new than one page holds: a fresh first page to start over from */
	| { type: 'gap'; data: InfiniteData<NotificationsPage> };

/**
 * Checks for notifications newer than the column's. The server can't be asked
 * for only what's newer, so this fetches the first page.
 */
export const fetchNotificationsUpdate = (
	key: ReturnType<typeof getNotificationsKey>,
	ctx: Pick<QC, 'signal'>,
): Promise<NotificationsUpdate> => {
	return fetchPage(key, undefined, ctx.signal);
};

/** Puts the notifications from a check above the ones the column holds now */
export const applyNotificationsUpdate = (
	data: InfiniteData<NotificationsPage>,
	update: NotificationsUpdate,
): NotificationsChange => {
	const fetched = update.notifications;

	if (fetched.length === 0) {
		return { type: 'none' };
	}

	const first = data.pages[0];

	// Any of the first page will do, so one deleted notification doesn't look like a gap
	const known = new Set(first.notifications.map(getNotificationId));
	const idx = known.size > 0 ? fetched.findIndex((notif) => known.has(getNotificationId(notif))) : fetched.length;

	if (idx === -1) {
		return { type: 'gap', data: { pages: [update], pageParams: [undefined] } };
	}

	const loaded = new Set<string>();
	for (const page of data.pages) {
		for (const notif of page.notifications) {
			loaded.add(getNotificationId(notif));
		}
	}

	const newer = fetched.slice(0, idx).filter((notif) => !loaded.has(getNotificationId(notif)));

	if (newer.length === 0) {
		return { type: 'none' };
	}

	const pages = data.pages.slice();
	pages[0] = createPage(first.cursor, newer.concat(first.notifications), first.slices);

	return { type: 'newer', data: { ...data, pages } };
};

/** What a slice holds, to tell whether regrouping changed it */
const getSliceSignature = (slice: NotificationSlice): string => {
	const items: Notification[] = 'items' in slice ? slice.items : [slice.item];
	return `${slice.type} ${slice.read} ${items.map((item) => `${getNotificationId(item)} ${item.cid}`).join(' ')}`;
};

/** Reuses the slices that regrouping left as they were, so their place in the column holds */
const keepUnchangedSlices = (
	slices: NotificationSlice[],
	previous: NotificationSlice[] | undefined,
): NotificationSlice[] => {
	if (!previous) {
		return slices;
	}

	const bySignature = new Map(previous.map((slice) => [getSliceSignature(slice), slice]));
	return slices.map((slice) => bySignature.get(getSliceSignature(slice)) ?? slice);
};
