import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AppBskyNotificationListNotifications } from '@atcute/bluesky';
import type { InfiniteData } from '@mary/solid-query';

import listNotifications from '../models/__fixtures__/listNotifications.json';
import { createNotificationSlices } from '../models/notifications';

import {
	FILTER_LIKES,
	type NotificationsChange,
	type NotificationsPage,
	applyNotificationsUpdate,
	fetchNotificationsUpdate,
	filterNotificationSlices,
	getNotifications,
	getNotificationsKey,
} from './get-notifications';

const server = vi.hoisted(() => ({ notifications: [] as object[], cursor: undefined as string | undefined }));

// The shared agent reads accounts from localStorage on import.
vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async () => ({
			rpc: {
				get: async (_nsid: string, { params }: { params: { limit: number } }) => ({
					ok: true,
					status: 200,
					data: { notifications: server.notifications.slice(0, params.limit), cursor: server.cursor },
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

describe('auto-load', () => {
	const UID = 'did:plc:mememememememememememe';
	const KEY = getNotificationsKey(UID);

	type Notif = AppBskyNotificationListNotifications.Notification;

	const fixture = (reason: string) => notifications.find((notif) => notif.reason === reason)!;

	let clock = 0;
	/** A notification newer than every one made before it, named by the last part of its URI */
	const make = (reason: string, name: string, isRead = false): Notif => {
		const base = fixture(reason);
		const uri = base.uri.replace(/[^/]+$/, name) as Notif['uri'];
		const indexedAt = new Date(Date.UTC(2026, 11, 15, 13, 0, clock++)).toISOString();

		return { ...base, uri, isRead, indexedAt };
	};

	const like = (name: string, isRead = false) => make('like', name, isRead);
	const reply = (name: string, isRead = false) => make('reply', name, isRead);
	const follow = (name: string, isRead = false) => make('follow', name, isRead);

	const fetchPage = async (list: Notif[], cursor?: string): Promise<NotificationsPage> => {
		server.notifications = list;
		server.cursor = cursor;

		return getNotifications({
			queryKey: KEY,
			signal: new AbortController().signal,
			pageParam: undefined,
			direction: 'forward',
			meta: undefined,
		} as any);
	};

	const open = async (...pages: Notif[][]): Promise<InfiniteData<NotificationsPage>> => {
		const loaded: NotificationsPage[] = [];
		for (const list of pages) {
			loaded.push(await fetchPage(list, 'more'));
		}

		return { pages: loaded, pageParams: loaded.map((_, idx) => (idx === 0 ? undefined : 'more')) };
	};

	/** Runs a check against a server now listing `list` newest first */
	const check = async (
		data: InfiniteData<NotificationsPage>,
		list: Notif[],
		cursor?: string,
	): Promise<NotificationsChange> => {
		server.notifications = list;
		server.cursor = cursor;

		const update = await fetchNotificationsUpdate(KEY, { signal: new AbortController().signal });
		return applyNotificationsUpdate(data, update);
	};

	const dataOf = (change: NotificationsChange) => {
		expect(change.type).not.toBe('none');
		return (change as Exclude<NotificationsChange, { type: 'none' }>).data;
	};

	const name = (notif: Notif) => notif.uri.slice(notif.uri.lastIndexOf('/') + 1);

	/** Each slice the column shows, as the names of its notifications */
	const shown = (data: InfiniteData<NotificationsPage>) => {
		return data.pages.flatMap((page) =>
			page.slices.map((slice) => ('items' in slice ? slice.items : [slice.item]).map(name).join('+')),
		);
	};

	afterEach(() => {
		server.notifications = [];
		server.cursor = undefined;
	});

	it('puts new notifications above the ones the column holds', async () => {
		const old = reply('old');
		const data = await open([old]);
		const change = await check(data, [follow('new'), old]);

		expect(change.type).toBe('newer');
		expect(shown(dataOf(change))).toEqual(['new', 'old']);
	});

	it('changes nothing when there is nothing new', async () => {
		const list = [reply('b'), reply('a')];
		const data = await open(list);

		expect(await check(data, list)).toEqual({ type: 'none' });
		expect(await check(data, [])).toEqual({ type: 'none' });
	});

	it('ignores an edit to a post it holds', async () => {
		const old = reply('old');
		const data = await open([old]);

		expect(await check(data, [{ ...old, cid: 'bafyreibbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' }])).toEqual({
			type: 'none',
		});
	});

	it('puts a new like into the group for its post, with the right count, and moves the group to the top', async () => {
		const first = like('like1');
		const between = reply('reply');
		const data = await open([between, first]);

		const second = like('like2');
		const once = dataOf(await check(data, [second, between, first]));

		expect(shown(once)).toEqual(['like2+like1', 'reply']);

		const third = like('like3');
		const twice = dataOf(await check(once, [third, second, between, first]));

		expect(shown(twice)).toEqual(['like3+like2+like1', 'reply']);
	});

	it('never lists a notification twice after several loads', async () => {
		const a = reply('a');
		const b = reply('b');
		let data = await open([b, a]);

		const c = reply('c');
		data = dataOf(await check(data, [c, b, a]));
		// The server put one it already listed back above the newest
		data = dataOf(await check(data, [follow('d'), a, c, b]));

		expect(shown(data)).toEqual(['d', 'c', 'b', 'a']);
	});

	it("doesn't take in what a later page already shows", async () => {
		const top = reply('top');
		const below = reply('below');
		const data = await open([top], [below]);

		const change = await check(data, [reply('new'), below, top]);

		expect(shown(dataOf(change))).toEqual(['new', 'top', 'below']);
	});

	it('finds a gap when none of the first page is in what came back', async () => {
		const data = await open([reply('b'), reply('a')], [reply('older')]);
		const change = await check(data, [reply('new2'), reply('new1')], 'next');

		expect(change.type).toBe('gap');

		const fresh = dataOf(change);
		expect(shown(fresh)).toEqual(['new2', 'new1']);
		expect(fresh.pages).toHaveLength(1);
		expect(fresh.pages[0].cursor).toBe('next');
	});

	it('is not thrown off when the top notification was deleted', async () => {
		const gone = reply('gone');
		const kept = reply('kept');
		const data = await open([gone, kept]);

		const change = await check(data, [reply('new'), kept]);

		expect(change.type).toBe('newer');
		expect(shown(dataOf(change))[0]).toBe('new');
	});

	it('keeps what the server says was read, so new notifications show as unread', async () => {
		const seen = like('seen', true);
		const old = reply('old', true);
		const data = await open([old, seen]);

		const fresh = dataOf(await check(data, [like('fresh'), reply('new'), old, seen]));
		const [group, newReply, oldReply] = fresh.pages[0].slices;

		expect(group.read).toBe(false);
		expect('items' in group && group.items.map((item) => item.isRead)).toEqual([false, true]);
		expect(newReply.read).toBe(false);
		expect(oldReply.read).toBe(true);
	});

	it('keeps the slices that did not change, so the column keeps their place', async () => {
		const old = reply('old');
		const data = await open([old]);
		const before = data.pages[0].slices[0];

		const after = dataOf(await check(data, [reply('new'), old]));

		expect(after.pages[0].slices[1]).toBe(before);
	});

	it('changes nothing visible when the column filter hides everything new', async () => {
		const old = reply('old');
		const data = await open([old]);
		const visible = (data: InfiniteData<NotificationsPage>) =>
			filterNotificationSlices(
				data.pages.flatMap((page) => page.slices),
				FILTER_LIKES,
			);

		const before = visible(data);
		const after = visible(dataOf(await check(data, [like('hidden'), old])));

		expect(after).toHaveLength(before.length);
		after.forEach((slice, idx) => expect(slice).toBe(before[idx]));
	});

	it('moves the date the column was read up to the newest notification', async () => {
		const old = reply('old');
		const data = await open([old]);
		const fresh = reply('new');

		const after = dataOf(await check(data, [fresh, old]));

		expect(after.pages[0].date).toBe(fresh.indexedAt);
	});
});
