import type { Did, ResourceUri } from '@atcute/lexicons';

import { type SignalizedProfile, createProfileId } from './profiles';

/** How long Bluesky gets to catch up, afterwards what it says is right */
const MAX_AGE = 60_000;

const follows = new Map<string, { uri: ResourceUri; date: number }>();

/**
 * Bluesky takes a moment to know about new follows. Until then, what it returns
 * can't be relied on to tell that someone was already followed.
 */
export const rememberFollow = (uid: Did, did: Did, uri: ResourceUri) => {
	follows.set(createProfileId(uid, did), { uri, date: Date.now() });
};

export const forgetFollow = (uid: Did, did: Did) => {
	follows.delete(createProfileId(uid, did));
};

/** Puts back a remembered follow, if a profile from Bluesky has just overwritten it */
export const restoreRecentFollow = (profile: SignalizedProfile) => {
	const id = createProfileId(profile.uid, profile.did);
	const follow = follows.get(id);

	if (!follow) {
		return;
	}

	if (Date.now() - follow.date > MAX_AGE) {
		follows.delete(id);
		return;
	}

	profile.viewer.following.value ||= follow.uri;
};
