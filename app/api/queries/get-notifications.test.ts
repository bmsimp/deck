import { describe, expect, it, vi } from 'vitest';

import type { AppBskyNotificationListNotifications } from '@atcute/bluesky';

import listNotifications from '../models/__fixtures__/listNotifications.json';
import { createNotificationSlices } from '../models/notifications';

import { filterNotificationSlices } from './get-notifications';

// The shared agent reads accounts from localStorage on import; filtering never
// touches it.
vi.mock('../globals/agent', () => ({ multiagent: {} }));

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
