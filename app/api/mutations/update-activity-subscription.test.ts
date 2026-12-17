import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppBskyActorDefs, AppBskyNotificationDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { mergeProfile } from '../stores/profiles';

import {
	canSubscribeToActivity,
	getActivitySubscriptionLevel,
	updateActivitySubscription,
} from './update-activity-subscription';

const UID = 'did:plc:mememememememememememe';

const server = vi.hoisted(() => ({
	calls: [] as [uid: string, name: string, input: object][],
	failing: false,
}));

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async (uid: string) => ({
			rpc: {
				post: async (
					name: string,
					{
						input,
					}: { input: { subject: Did; activitySubscription: AppBskyNotificationDefs.ActivitySubscription } },
				) => {
					server.calls.push([uid, name, input]);

					if (server.failing) {
						return { ok: false, status: 500, headers: new Headers(), data: { error: 'InternalServerError' } };
					}

					// Bluesky leaves the subscription out once it's turned off
					const { subject, activitySubscription } = input;
					const enabled = activitySubscription.post || activitySubscription.reply;

					return {
						ok: true,
						status: 200,
						headers: new Headers(),
						data: enabled ? { subject, activitySubscription } : { subject },
					};
				},
			},
		}),
	},
}));

let count = 0;
const createProfile = (extra?: Partial<AppBskyActorDefs.ProfileViewDetailed>) => {
	return mergeProfile(UID, {
		did: `did:plc:target${count++}`,
		handle: 'alice.test',
		postsCount: 1,
		...extra,
	});
};

beforeEach(() => {
	server.calls = [];
	server.failing = false;
});

describe('updateActivitySubscription', () => {
	it.each([
		['posts', { post: true, reply: false }],
		['posts-and-replies', { post: true, reply: true }],
	] as const)('subscribes to %s before the server answers', async (level, activitySubscription) => {
		const profile = createProfile();
		expect(getActivitySubscriptionLevel(profile)).toBe('off');

		const promise = updateActivitySubscription(profile, level);
		expect(getActivitySubscriptionLevel(profile)).toBe(level);

		await promise;
		expect(getActivitySubscriptionLevel(profile)).toBe(level);
		expect(server.calls).toEqual([
			[UID, 'app.bsky.notification.putActivitySubscription', { subject: profile.did, activitySubscription }],
		]);
	});

	it('turns a subscription off', async () => {
		const profile = createProfile({ viewer: { activitySubscription: { post: true, reply: true } } });
		expect(getActivitySubscriptionLevel(profile)).toBe('posts-and-replies');

		await updateActivitySubscription(profile, 'off');

		expect(getActivitySubscriptionLevel(profile)).toBe('off');
		expect(server.calls).toEqual([
			[
				UID,
				'app.bsky.notification.putActivitySubscription',
				{ subject: profile.did, activitySubscription: { post: false, reply: false } },
			],
		]);
	});

	it('ends up with the last choice when changed again before the server answers', async () => {
		const profile = createProfile();

		await Promise.all([
			updateActivitySubscription(profile, 'posts'),
			updateActivitySubscription(profile, 'posts-and-replies'),
		]);

		expect(getActivitySubscriptionLevel(profile)).toBe('posts-and-replies');
		expect(server.calls.at(-1)![2]).toMatchObject({ activitySubscription: { post: true, reply: true } });
	});

	it('goes back when the server refuses', async () => {
		server.failing = true;
		const profile = createProfile({ viewer: { activitySubscription: { post: true, reply: false } } });

		await expect(updateActivitySubscription(profile, 'off')).rejects.toThrow();

		await vi.waitFor(() => expect(getActivitySubscriptionLevel(profile)).toBe('posts'));
	});
});

describe('canSubscribeToActivity', () => {
	const following = `at://${UID}/app.bsky.graph.follow/1` as const;
	const followedBy = 'at://did:plc:alice/app.bsky.graph.follow/1' as const;

	const can = (allowSubscriptions: string | undefined, viewer: AppBskyActorDefs.ViewerState) => {
		const associated = allowSubscriptions ? { activitySubscription: { allowSubscriptions } } : undefined;
		return canSubscribeToActivity(createProfile({ associated, viewer }));
	};

	it.each(['followers', undefined])('lets followers subscribe (declared: %s)', (declared) => {
		expect(can(declared, { following })).toBe(true);
		expect(can(declared, { followedBy })).toBe(false);
	});

	it('lets only mutuals subscribe when the account asks for that', () => {
		expect(can('mutuals', { following, followedBy })).toBe(true);
		expect(can('mutuals', { following })).toBe(false);
	});

	it.each(['none', 'something-new'])('lets nobody subscribe (declared: %s)', (declared) => {
		expect(can(declared, { following, followedBy })).toBe(false);
	});

	it('is off between accounts that block each other, and for yourself', () => {
		expect(can('followers', { following, blockedBy: true })).toBe(false);
		expect(can('followers', { following, blocking: `at://${UID}/app.bsky.graph.block/1` })).toBe(false);

		const self = mergeProfile(UID, { did: UID, handle: 'me.test', postsCount: 1, viewer: { following } });
		expect(canSubscribeToActivity(self)).toBe(false);
	});
});
