import { describe, expect, it, vi } from 'vitest';

import type { AppBskyNotificationListNotifications } from '@atcute/bluesky';

import { filterNotificationSlices } from '../queries/get-notifications';

import listNotifications from './__fixtures__/listNotifications-new-reasons.json';
import { type NotificationSlice, createNotificationSlices } from './notifications';

// Hand-built `app.bsky.notification.listNotifications` response (the endpoint
// needs auth, so there's no public capture), newest first: an unknown future
// reason, two likes and a repost of carol's post via my repost, then one of
// each other newer reason, and a plain like on my own post.
// The shared agent reads accounts from localStorage on import; these tests never
// touch the network.
vi.mock('../globals/agent', () => ({ multiagent: {} }));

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
	it('shows each newer reason, grouping via-repost likes by the original post, and skips unknown reasons', () => {
		expect(summarize(createNotificationSlices(notifications))).toEqual([
			{ type: 'like-via-repost', key: CAROLS_POST, authors: ['alice.test', 'bob.test'] },
			{ type: 'repost-via-repost', key: CAROLS_POST, authors: ['alice.test'] },
			{ type: 'subscribed-post', key: undefined, authors: ['carol.test'] },
			{ type: 'starterpack-joined', key: MY_STARTER_PACK, authors: ['dave.test'] },
			{ type: 'verified', key: undefined, authors: ['verifier.test'] },
			{ type: 'unverified', key: undefined, authors: ['verifier.test'] },
			{ type: 'contact-match', key: undefined, authors: ['erin.test'] },
			{ type: 'like', key: MY_POST, authors: ['bob.test'] },
		]);
	});
});

describe('filterNotificationSlices', () => {
	const slices = createNotificationSlices(notifications);

	it('shows everything when nothing is filtered out', () => {
		expect(filterNotificationSlices(slices, 0)).toEqual(slices);
	});

	// Masks persisted before the newer reasons existed used these bits:
	// follows 1, likes 2, mentions 4, quotes 8, replies 16, reposts 32.
	it('decodes a mask saved by the old code to the same filters, showing the newer reasons', () => {
		const hideLikesAndReposts = 2 | 32;

		expect(filterNotificationSlices(slices, hideLikesAndReposts).map((slice) => slice.type)).toEqual([
			'like-via-repost',
			'repost-via-repost',
			'subscribed-post',
			'starterpack-joined',
			'verified',
			'unverified',
			'contact-match',
		]);
	});
});
