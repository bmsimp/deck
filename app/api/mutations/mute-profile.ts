import { ok } from '@atcute/client';

import { multiagent } from '../globals/agent';
import type { SignalizedProfile } from '../stores/profiles';
import { createToggleMutation } from '../utils/toggle-mutation';

/**
 * How much of someone an account mutes. Anything but `none` and `everything` is
 * a scoped mute. A string, as the mutation queue compares choices with `===`.
 */
export type ProfileMute = 'none' | 'everything' | 'reposts' | 'quoteposts' | 'reposts+quoteposts';

export const getProfileMute = (profile: SignalizedProfile): ProfileMute => {
	const viewer = profile.viewer;

	if (viewer.muted.value) {
		return 'everything';
	}

	return toProfileMute(!!viewer.mutedOnlyReposts.value, !!viewer.mutedOnlyQuoteposts.value);
};

export const toProfileMute = (reposts: boolean, quoteposts: boolean): ProfileMute => {
	if (reposts && quoteposts) {
		return 'reposts+quoteposts';
	}
	if (reposts) {
		return 'reposts';
	}
	if (quoteposts) {
		return 'quoteposts';
	}

	return 'none';
};

export const isMutingReposts = (mute: ProfileMute) => mute === 'reposts' || mute === 'reposts+quoteposts';
export const isMutingQuoteposts = (mute: ProfileMute) =>
	mute === 'quoteposts' || mute === 'reposts+quoteposts';

const setProfileMute = (profile: SignalizedProfile, mute: ProfileMute) => {
	const viewer = profile.viewer;

	viewer.muted.value = mute === 'everything';
	viewer.mutedOnlyReposts.value = isMutingReposts(mute);
	viewer.mutedOnlyQuoteposts.value = isMutingQuoteposts(mute);
};

const createProfileMuteMutation = (profile: SignalizedProfile) => {
	return createToggleMutation<ProfileMute, void, ProfileMute>({
		initialState: () => getProfileMute(profile),
		mutate: async (_prevMute, nextMute) => {
			const uid = profile.uid;
			const agent = await multiagent.connect(uid);

			if (nextMute !== 'none') {
				// Each call replaces the stored scope, so the whole choice is always sent.
				// Sending neither scope is a full mute.
				await ok(
					agent.rpc.post('app.bsky.graph.muteActor', {
						as: null,
						input: {
							actor: profile.did,
							...(isMutingReposts(nextMute) && { onlyReposts: true }),
							...(isMutingQuoteposts(nextMute) && { onlyQuoteposts: true }),
						},
					}),
				);
			} else {
				await ok(
					agent.rpc.post('app.bsky.graph.unmuteActor', {
						as: null,
						input: {
							actor: profile.did,
						},
					}),
				);
			}

			return nextMute;
		},
		finalize: (mute) => {
			setProfileMute(profile, mute);
		},
	});
};

const mutations = new WeakMap<SignalizedProfile, ReturnType<typeof createProfileMuteMutation>>();

export const updateProfileMute = (profile: SignalizedProfile, mute: ProfileMute) => {
	let mutate = mutations.get(profile);
	if (!mutate) {
		mutations.set(profile, (mutate = createProfileMuteMutation(profile)));
	}

	const promise = mutate(mute);

	setProfileMute(profile, mute);

	return promise;
};
