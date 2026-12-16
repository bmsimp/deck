import type { ComAtprotoRepoStrongRef } from '@atcute/atproto';
import type { AppBskyActorProfile } from '@atcute/bluesky';

/**
 * Returns a copy of the profile record with `pinnedPost` set to `ref`, or
 * removed when `ref` is undefined. Every other field is carried over as-is.
 */
export const withPinnedPost = (
	record: AppBskyActorProfile.Main | undefined,
	ref: ComAtprotoRepoStrongRef.Main | undefined,
): AppBskyActorProfile.Main => {
	const { pinnedPost: _, ...rest } = record ?? { $type: 'app.bsky.actor.profile' };

	return ref ? { ...rest, pinnedPost: ref } : rest;
};
