import {
	type ModerationCause,
	type ModerationOptions,
	decideMutedPermanentModeration,
	decideMutedTemporaryModeration,
	decideProfileLabelModeration,
} from '..';
import type { SignalizedProfile } from '../../stores/profiles';

export const moderateProfile = (profile: SignalizedProfile, opts: ModerationOptions) => {
	const viewer = profile.viewer;

	const labels = profile.labels.value;
	const isMuted = viewer.muted.value;

	const accu: ModerationCause[] = [];
	const did = profile.did;

	decideProfileLabelModeration(accu, labels, did, opts);
	decideMutedPermanentModeration(accu, isMuted);
	decideMutedTemporaryModeration(accu, did, opts);

	return accu;
};
