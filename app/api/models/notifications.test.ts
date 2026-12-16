import { describe, expect, it } from 'vitest';

import type { AppBskyNotificationListNotifications } from '@atcute/bluesky';

import listNotifications from './__fixtures__/listNotifications.json';
import { type NotificationSlice, createNotificationSlices } from './notifications';

// Hand-built `app.bsky.notification.listNotifications` response, newest first
// (the endpoint needs auth, so there's no public capture). It has one of each
// reason, two likes of carol's post via my repost, and an unknown future reason.
const notifications = listNotifications.notifications as AppBskyNotificationListNotifications.Notification[];

const CAROLS_POST = 'at://did:plc:carolccccccccccccccccccc/app.bsky.feed.post/3mabcoriginal';
const MY_POST = 'at://did:plc:mememememememememememe/app.bsky.feed.post/3mabcmypost';
const MY_STARTER_PACK = 'at://did:plc:mememememememememememe/app.bsky.graph.starterpack/3mabcpack';

const summarize = (slices: NotificationSlice[]) => {
	return slices.map((slice) => ({
		type: slice.type,
		key: 'key' in slice ? slice.key : undefined,
		authors: 'items' in slice ? slice.items.map((n) => n.author.handle) : [slice.item.author.handle],
	}));
};

describe('createNotificationSlices', () => {
	it('shows each reason, grouping via-repost likes by the original post, and skips unknown reasons', () => {
		expect(summarize(createNotificationSlices(notifications))).toEqual([
			{ type: 'like-via-repost', key: CAROLS_POST, authors: ['alice.test', 'bob.test'] },
			{ type: 'repost-via-repost', key: CAROLS_POST, authors: ['alice.test'] },
			{ type: 'subscribed-post', key: undefined, authors: ['carol.test'] },
			{ type: 'starterpack-joined', key: MY_STARTER_PACK, authors: ['dave.test'] },
			{ type: 'verified', key: undefined, authors: ['verifier.test'] },
			{ type: 'unverified', key: undefined, authors: ['verifier.test'] },
			{ type: 'contact-match', key: undefined, authors: ['erin.test'] },
			{ type: 'like', key: MY_POST, authors: ['bob.test'] },
			{ type: 'repost', key: MY_POST, authors: ['alice.test'] },
			{ type: 'quote', key: undefined, authors: ['dave.test'] },
			{ type: 'reply', key: undefined, authors: ['carol.test'] },
			{ type: 'mention', key: undefined, authors: ['bob.test'] },
			{ type: 'follow', key: undefined, authors: ['erin.test'] },
		]);
	});
});
