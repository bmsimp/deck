import type {
	AppBskyFeedLike,
	AppBskyFeedPost,
	AppBskyFeedRepost,
	AppBskyGraphFollow,
	AppBskyNotificationListNotifications,
} from '@atcute/client/lexicons';

import { getCollectionId } from '../utils/misc';

type Notification = AppBskyNotificationListNotifications.Notification;

type FollowRecord = AppBskyGraphFollow.Record;
type LikeRecord = AppBskyFeedLike.Record;
type PostRecord = AppBskyFeedPost.Record;
type RepostRecord = AppBskyFeedRepost.Record;

export type FollowNotification = Notification & { reason: 'follow'; record: FollowRecord };
export type LikeNotification = Notification & { reason: 'like'; record: LikeRecord };
export type MentionNotification = Notification & { reason: 'mention'; record: PostRecord };
export type QuoteNotification = Notification & { reason: 'quote'; record: PostRecord };
export type ReplyNotification = Notification & { reason: 'reply'; record: PostRecord };
export type RepostNotification = Notification & { reason: 'repost'; record: RepostRecord };
/** Someone liked a repost you made, `record.subject` is the original post */
export type LikeViaRepostNotification = Notification & { reason: 'like-via-repost'; record: LikeRecord };
/** Someone reposted a repost you made, `record.subject` is the original post */
export type RepostViaRepostNotification = Notification & {
	reason: 'repost-via-repost';
	record: RepostRecord;
};
/** A new post from an account you've subscribed to (activity subscriptions) */
export type SubscribedPostNotification = Notification & { reason: 'subscribed-post'; record: PostRecord };
/** Someone signed up via your starter pack, `reasonSubject` is the starter pack */
export type StarterpackJoinedNotification = Notification & { reason: 'starterpack-joined' };
export type VerifiedNotification = Notification & { reason: 'verified' };
export type UnverifiedNotification = Notification & { reason: 'unverified' };
export type ContactMatchNotification = Notification & { reason: 'contact-match' };

/** Notifications grouped by reason alone */
export type NoticeNotification =
	| FollowNotification
	| VerifiedNotification
	| UnverifiedNotification
	| ContactMatchNotification;

/** Notifications grouped by reason and subject */
export type SubjectNotification =
	| LikeNotification
	| RepostNotification
	| LikeViaRepostNotification
	| RepostViaRepostNotification
	| StarterpackJoinedNotification;

/** Notifications that are rendered as the post itself */
export type PostNotification =
	| MentionNotification
	| QuoteNotification
	| ReplyNotification
	| SubscribedPostNotification;

interface GroupedSlice<T extends Notification> {
	type: T['reason'];
	read: boolean;
	date: number;
	items: T[];
}

interface KeyedSlice<T extends Notification> extends GroupedSlice<T> {
	key: string;
}

interface SingleSlice<T extends Notification> {
	type: T['reason'];
	read: boolean;
	date: number;
	item: T;
}

export type FollowNotificationSlice = GroupedSlice<FollowNotification>;
export type VerifiedNotificationSlice = GroupedSlice<VerifiedNotification>;
export type UnverifiedNotificationSlice = GroupedSlice<UnverifiedNotification>;
export type ContactMatchNotificationSlice = GroupedSlice<ContactMatchNotification>;

export type LikeNotificationSlice = KeyedSlice<LikeNotification>;
export type RepostNotificationSlice = KeyedSlice<RepostNotification>;
export type LikeViaRepostNotificationSlice = KeyedSlice<LikeViaRepostNotification>;
export type RepostViaRepostNotificationSlice = KeyedSlice<RepostViaRepostNotification>;
export type StarterpackJoinedNotificationSlice = KeyedSlice<StarterpackJoinedNotification>;

export type MentionNotificationSlice = SingleSlice<MentionNotification>;
export type QuoteNotificationSlice = SingleSlice<QuoteNotification>;
export type ReplyNotificationSlice = SingleSlice<ReplyNotification>;
export type SubscribedPostNotificationSlice = SingleSlice<SubscribedPostNotification>;

export type NoticeNotificationSlice =
	| FollowNotificationSlice
	| VerifiedNotificationSlice
	| UnverifiedNotificationSlice
	| ContactMatchNotificationSlice;

export type SubjectNotificationSlice =
	| LikeNotificationSlice
	| RepostNotificationSlice
	| LikeViaRepostNotificationSlice
	| RepostViaRepostNotificationSlice
	| StarterpackJoinedNotificationSlice;

export type PostNotificationSlice =
	| MentionNotificationSlice
	| QuoteNotificationSlice
	| ReplyNotificationSlice
	| SubscribedPostNotificationSlice;

export type NotificationSlice = NoticeNotificationSlice | SubjectNotificationSlice | PostNotificationSlice;

export type NotificationType = NotificationSlice['type'];

// 6 hours
const MAX_MERGE_TIME = 6 * 60 * 60 * 1_000;

const getSubjectKey = (item: Notification): string | undefined => {
	switch (item.reason as string) {
		case 'like':
		case 'repost': {
			const key = item.reasonSubject;

			// skip if they're not related to posts.
			return key && getCollectionId(key) === 'app.bsky.feed.post' ? key : undefined;
		}
		case 'like-via-repost':
		case 'repost-via-repost': {
			// `reasonSubject` is our repost, `record.subject` is the post that was
			// reposted, which is what we want to show and group by.
			const key = (item.record as Partial<LikeRecord | RepostRecord> | undefined)?.subject?.uri;
			return typeof key === 'string' && getCollectionId(key) === 'app.bsky.feed.post' ? key : undefined;
		}
		case 'starterpack-joined': {
			return item.reasonSubject;
		}
	}
};

export const createNotificationSlices = (notifications: Notification[]) => {
	const len = notifications.length;

	const slices: NotificationSlice[] = [];
	let slen = 0;

	loop: for (let i = len - 1; i >= 0; i--) {
		const item = notifications[i];
		// Reasons that we don't know about (yet) fall through every branch below
		// and gets skipped.
		const reason = item.reason as string;

		const date = new Date(item.indexedAt).getTime();

		if (
			reason === 'follow' ||
			reason === 'verified' ||
			reason === 'unverified' ||
			reason === 'contact-match'
		) {
			for (let j = 0; j < slen; j++) {
				const slice = slices[j] as NoticeNotificationSlice;

				if (slice.type !== reason) {
					continue;
				}

				if (date - slice.date <= MAX_MERGE_TIME) {
					// @ts-expect-error this won't mix up, as we already filter by type
					slice.items.unshift(item);

					if (!item.isRead) {
						slice.read = false;
					}

					if (j !== 0) {
						slices.splice(j, 1);
						slices.unshift(slice);
					}

					continue loop;
				}
			}

			slen++;

			slices.unshift({
				type: reason,
				read: item.isRead,
				date: date,
				// @ts-expect-error
				items: [item],
			});
		} else if (
			reason === 'like' ||
			reason === 'repost' ||
			reason === 'like-via-repost' ||
			reason === 'repost-via-repost' ||
			reason === 'starterpack-joined'
		) {
			const key = getSubjectKey(item);

			if (key === undefined) {
				continue;
			}

			for (let j = 0; j < slen; j++) {
				const slice = slices[j] as SubjectNotificationSlice;

				if (slice.type !== reason || slice.key !== key) {
					continue;
				}

				if (date - slice.date <= MAX_MERGE_TIME) {
					// @ts-expect-error this won't mix up, as we already filter by type
					slice.items.unshift(item);

					if (!item.isRead) {
						slice.read = false;
					}

					if (j !== 0) {
						slices.splice(j, 1);
						slices.unshift(slice);
					}

					continue loop;
				}
			}

			slen++;

			slices.unshift({
				type: reason,
				read: item.isRead,
				key: key,
				date: date,
				// @ts-expect-error
				items: [item],
			});
		} else if (
			reason === 'reply' ||
			reason === 'quote' ||
			reason === 'mention' ||
			reason === 'subscribed-post'
		) {
			slen++;

			slices.unshift({
				type: reason,
				read: item.isRead,
				date: date,
				// @ts-expect-error
				item: item,
			});
		}
	}

	return slices;
};
