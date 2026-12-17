import type { AppBskyNotificationDefs } from '@atcute/bluesky';
import { ok } from '@atcute/client';

import { multiagent } from '../globals/agent';
import type { SignalizedProfile } from '../stores/profiles';
import { createToggleMutation } from '../utils/toggle-mutation';

/** Which of an account's new posts to get notifications for. */
export type ActivitySubscriptionLevel = 'off' | 'posts' | 'posts-and-replies';

export const ACTIVITY_SUBSCRIPTION_LABELS: Record<ActivitySubscriptionLevel, string> = {
	off: `Off`,
	posts: `Posts`,
	'posts-and-replies': `Posts and replies`,
};

type ActivitySubscription = AppBskyNotificationDefs.ActivitySubscription;

const SUBSCRIPTIONS: Record<ActivitySubscriptionLevel, ActivitySubscription> = {
	off: { post: false, reply: false },
	posts: { post: true, reply: false },
	'posts-and-replies': { post: true, reply: true },
};

export const getActivitySubscriptionLevel = (profile: SignalizedProfile): ActivitySubscriptionLevel => {
	const subscription = profile.viewer.activitySubscription.value;
	return subscription?.reply ? 'posts-and-replies' : subscription?.post ? 'posts' : 'off';
};

/** Bluesky takes a subscription regardless, but only sends notifications when this is true. */
export const canSubscribeToActivity = (profile: SignalizedProfile): boolean => {
	const { blocking, blockedBy, following, followedBy } = profile.viewer;

	if (profile.did === profile.uid || blocking.value || blockedBy.value) {
		return false;
	}

	switch (profile.associated.value.activitySubscription.allowSubscriptions) {
		case 'followers':
			return !!following.value;
		case 'mutuals':
			return !!following.value && !!followedBy.value;
		default:
			return false;
	}
};

const createActivitySubscriptionMutation = (profile: SignalizedProfile) => {
	return createToggleMutation<ActivitySubscription | undefined, void, ActivitySubscriptionLevel>({
		initialState: () => profile.viewer.activitySubscription.value,
		mutate: async (_prev, level) => {
			const agent = await multiagent.connect(profile.uid);

			const data = await ok(
				agent.rpc.post('app.bsky.notification.putActivitySubscription', {
					input: {
						subject: profile.did,
						activitySubscription: SUBSCRIPTIONS[level],
					},
				}),
			);

			return data.activitySubscription;
		},
		finalize: (subscription) => {
			profile.viewer.activitySubscription.value = subscription;
		},
	});
};

const mutations = new WeakMap<SignalizedProfile, ReturnType<typeof createActivitySubscriptionMutation>>();

export const updateActivitySubscription = (profile: SignalizedProfile, level: ActivitySubscriptionLevel) => {
	let mutate = mutations.get(profile);
	if (!mutate) {
		mutations.set(profile, (mutate = createActivitySubscriptionMutation(profile)));
	}

	const promise = mutate(level);

	profile.viewer.activitySubscription.value = SUBSCRIPTIONS[level];

	return promise;
};
