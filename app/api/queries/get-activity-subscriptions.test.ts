import { expect, it, vi } from 'vitest';

import { QueryClient } from '@mary/solid-query';

import { getActivitySubscriptionLevel } from '../mutations/update-activity-subscription';

import { getActivitySubscriptions, getActivitySubscriptionsKey } from './get-activity-subscriptions';

const UID = 'did:plc:mememememememememememe';

const server = vi.hoisted(() => ({ calls: [] as unknown[] }));

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async (uid: string) => ({
			rpc: {
				get: async (name: string, { params }: { params: { cursor?: string } }) => {
					server.calls.push([uid, name, params.cursor]);

					const data = !params.cursor
						? {
								cursor: 'next',
								subscriptions: [
									{
										did: 'did:plc:alice',
										handle: 'alice.test',
										viewer: { muted: true, activitySubscription: { post: true, reply: true } },
									},
								],
							}
						: {
								// Bluesky doesn't say what the subscription is when it's not in effect
								subscriptions: [{ did: 'did:plc:bob', handle: 'bob.test', viewer: { muted: false } }],
							};

					return { ok: true, status: 200, headers: new Headers(), data };
				},
			},
		}),
	},
}));

it('lists every account subscribed to, muted ones and ones not in effect included', async () => {
	const data = await new QueryClient().fetchInfiniteQuery({
		queryKey: getActivitySubscriptionsKey(UID),
		queryFn: getActivitySubscriptions,
		initialPageParam: undefined as string | undefined,
		getNextPageParam: (last) => last.cursor,
		pages: 3,
	});

	const profiles = data.pages.flatMap((page) => page.profiles);

	expect(profiles.map((profile) => [profile.handle.value, getActivitySubscriptionLevel(profile)])).toEqual([
		['alice.test', 'posts-and-replies'],
		['bob.test', 'off'],
	]);
	expect(server.calls).toEqual([
		[UID, 'app.bsky.notification.listActivitySubscriptions', undefined],
		[UID, 'app.bsky.notification.listActivitySubscriptions', 'next'],
	]);
});
