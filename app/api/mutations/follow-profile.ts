import type { AppBskyGraphFollow } from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { ResourceUri } from '@atcute/lexicons';

import { multiagent } from '../globals/agent';
import type { SignalizedProfile } from '../stores/profiles';
import { forgetFollow } from '../stores/recent-follows';
import { getCurrentDate, getRecordId } from '../utils/misc';
import { createToggleMutation } from '../utils/toggle-mutation';

const followRecordType = 'app.bsky.graph.follow';

const createProfileFollowMutation = (profile: SignalizedProfile) => {
	return createToggleMutation({
		initialState: () => profile.viewer.following.value,
		mutate: async (prevFollowingUri, shouldFollow) => {
			const uid = profile.uid;
			const agent = await multiagent.connect(uid);

			if (shouldFollow) {
				const record: AppBskyGraphFollow.Main = {
					$type: 'app.bsky.graph.follow',
					createdAt: getCurrentDate(),
					subject: profile.did,
				};

				const data = await ok(
					agent.rpc.post('com.atproto.repo.createRecord', {
						input: {
							repo: uid,
							collection: followRecordType,
							record: record,
						},
					}),
				);

				return data.uri;
			} else {
				if (prevFollowingUri) {
					await ok(
						agent.rpc.post('com.atproto.repo.deleteRecord', {
							input: {
								repo: uid,
								collection: followRecordType,
								rkey: getRecordId(prevFollowingUri),
							},
						}),
					);
				}

				return undefined;
			}
		},
		finalize: (followingUri) => {
			profile.viewer.following.value = followingUri;
		},
	});
};

const mutations = new WeakMap<SignalizedProfile, ReturnType<typeof createProfileFollowMutation>>();

export const updateProfileFollow = (profile: SignalizedProfile, follow: boolean) => {
	if (!follow) {
		forgetFollow(profile.uid, profile.did);
	}

	let mutate = mutations.get(profile);
	if (!mutate) {
		mutations.set(profile, (mutate = createProfileFollowMutation(profile)));
	}

	const promise = mutate(follow);
	const followingUri = profile.viewer.following;

	if (!!followingUri.value !== follow) {
		profile.followersCount.value += followingUri.value ? -1 : 1;
		followingUri.value = follow ? ('pending' as ResourceUri) : undefined;
	}

	return promise;
};
