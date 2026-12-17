import type { AppBskyActorDefs } from '@atcute/bluesky';

import {
	type ModerationCause,
	type ModerationOptions,
	decideMutedPermanentModeration,
	decideMutedTemporaryModeration,
	decideProfileLabelModeration,
} from '..';

type ProfileView =
	| AppBskyActorDefs.ProfileView
	| AppBskyActorDefs.ProfileViewBasic
	| AppBskyActorDefs.ProfileViewDetailed;

export const decideBasicProfile = (view: ProfileView, opts: ModerationOptions) => {
	const accu: ModerationCause[] = [];
	const did = view.did;

	decideProfileLabelModeration(accu, view.labels, did, opts);
	decideMutedPermanentModeration(accu, !!view.viewer?.muted);
	decideMutedTemporaryModeration(accu, did, opts);

	return accu;
};
