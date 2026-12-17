import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AppBskyNotificationListNotifications } from '@atcute/bluesky';

import listNotifications from '../models/__fixtures__/listNotifications.json';
import { createNotificationSlices } from '../models/notifications';

import {
	filterNotificationSlices,
	getNotifications,
	getNotificationsKey,
	getNotificationsLatest,
	getNotificationsLatestKey,
	isNotificationsStale,
} from './get-notifications';

const server = vi.hoisted(() => ({ notifications: [] as object[] }));

// The shared agent reads accounts from localStorage on import.
vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async () => ({
			rpc: {
				get: async (_nsid: string, { params }: { params: { limit: number } }) => ({
					ok: true,
					status: 200,
					data: { notifications: server.notifications.slice(0, params.limit) },
				}),
			},
		}),
	},
}));

const notifications = listNotifications.notifications as AppBskyNotificationListNotifications.Notification[];
const slices = createNotificationSlices(notifications);

const NEWER_REASONS = [
	'like-via-repost',
	'repost-via-repost',
	'subscribed-post',
	'starterpack-joined',
	'verified',
	'unverified',
	'contact-match',
];

const shownTypes = (mask: number) => filterNotificationSlices(slices, mask).map((slice) => slice.type);

describe('filterNotificationSlices', () => {
	it('shows everything when nothing is filtered out', () => {
		expect(filterNotificationSlices(slices, 0)).toEqual(slices);
	});

	// Masks persisted before the newer reasons existed used these bits.
	it.each([
		['follow', 1 << 0],
		['like', 1 << 1],
		['mention', 1 << 2],
		['quote', 1 << 3],
		['reply', 1 << 4],
		['repost', 1 << 5],
	])('a mask saved by the old code with only the %s bit still hides just that reason', (reason, bit) => {
		const shown = shownTypes(bit);

		expect(shown).not.toContain(reason);
		expect(shown).toHaveLength(slices.length - 1);
	});

	it('shows the newer reasons under a mask saved by the old code that hid everything it knew', () => {
		const hideAllOld = (1 << 6) - 1;

		expect(shownTypes(hideAllOld)).toEqual(NEWER_REASONS);
	});
});

describe('isNotificationsStale', () => {
	const UID = 'did:plc:mememememememememememe';

	const ORIGINAL_CID = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
	const OTHER_CID = 'bafyreibbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

	const fixture = (reason: string) => notifications.find((notif) => notif.reason === reason)!;

	const fetchListing = async () => {
		const page = await getNotifications({
			queryKey: getNotificationsKey(UID),
			signal: new AbortController().signal,
			pageParam: undefined,
			direction: 'forward',
			meta: undefined,
		} as any);

		return { pages: [page], pageParams: [undefined] };
	};

	const fetchLatest = () => {
		return getNotificationsLatest({
			queryKey: getNotificationsLatestKey(UID),
			signal: new AbortController().signal,
			meta: undefined,
		} as any);
	};

	afterEach(() => {
		server.notifications = [];
	});

	it.each(['reply', 'mention', 'quote'])('is false when the latest %s was only edited', async (reason) => {
		server.notifications = [{ ...fixture(reason), cid: ORIGINAL_CID }, fixture('follow')];
		const listing = await fetchListing();

		server.notifications = [{ ...fixture(reason), cid: OTHER_CID }, fixture('follow')];

		expect(isNotificationsStale(listing, await fetchLatest())).toBe(false);
	});

	it('is true when there is a newer notification on top', async () => {
		server.notifications = [{ ...fixture('mention'), cid: ORIGINAL_CID }];
		const listing = await fetchListing();

		server.notifications = [{ ...fixture('reply'), cid: OTHER_CID }, ...server.notifications];

		expect(isNotificationsStale(listing, await fetchLatest())).toBe(true);
	});

	// Bluesky sends `unverified` with the URI of the verification that was removed.
	it('is true when a newer notification shares its URI with the one below it', async () => {
		const verified = { ...fixture('verified'), cid: ORIGINAL_CID };

		server.notifications = [verified];
		const listing = await fetchListing();

		server.notifications = [{ ...verified, reason: 'unverified', cid: OTHER_CID }, verified];

		expect(isNotificationsStale(listing, await fetchLatest())).toBe(true);
	});

	it('is false until both have loaded', () => {
		expect(isNotificationsStale(undefined, undefined)).toBe(false);
	});
});
