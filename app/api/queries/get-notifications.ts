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

/**
 * Identifies a notification by its URI and reason. Not its CID, which changes
 * when the post is edited, and not its URI alone, which notifications can share:
 * `unverified` has the URI of the `verified` it undoes.
 */
const getNotificationId = (notif: AppBskyNotificationListNotifications.Notification) => {
	return `${notif.reason} ${notif.uri}`;
};

export interface NotificationsPage {
	cursor: string | undefined;
	slices: NotificationSlice[];
	date: string | undefined;
	topId: string | undefined;
}

export const getNotificationsKey = (uid: Did, limit: number = 30) => {
	return ['getNotifications', uid, limit] as const;
};
export const getNotifications = wrapInfiniteQuery(
	async (ctx: QC<ReturnType<typeof getNotificationsKey>, string | undefined>) => {
		const [, uid, limit] = ctx.queryKey;

		const agent = await multiagent.connect(uid);

		const data = await ok(
			agent.rpc.get('app.bsky.notification.listNotifications', {
				signal: ctx.signal,
				params: {
					cursor: ctx.pageParam,
					limit: limit,
				},
			}),
		);

		const notifications = data.notifications;

		const first = notifications.length > 0 ? notifications[0] : undefined;

		const page: NotificationsPage = {
			cursor: data.cursor,
			slices: createNotificationSlices(notifications),
			topId: first && getNotificationId(first),
			date: first?.indexedAt,
		};

		return page;
	},
);

export interface NotificationsLatestResult {
	topId: string | undefined;
	read: boolean;
}

export const getNotificationsLatestKey = (uid: Did) => {
	return ['getNotificationsLatest', uid] as const;
};
export const getNotificationsLatest = async (ctx: QC<ReturnType<typeof getNotificationsLatestKey>>) => {
	const [, uid] = ctx.queryKey;

	const agent = await multiagent.connect(uid);

	const data = await ok(
		agent.rpc.get('app.bsky.notification.listNotifications', {
			signal: ctx.signal,
			params: {
				limit: 1,
			},
		}),
	);

	const notifications = data.notifications;

	if (notifications.length > 0) {
		const notif = notifications[0];

		return { topId: getNotificationId(notif), read: notif.isRead };
	}

	return { topId: undefined, read: true };
};

/** Whether there are notifications newer than the ones the column is showing */
export const isNotificationsStale = (
	listingData: InfiniteData<NotificationsPage> | undefined,
	latestData: NotificationsLatestResult | undefined,
) => {
	return listingData && latestData?.topId ? latestData.topId !== listingData.pages[0].topId : false;
};
