import type { AppBskyActorDefs } from '@atcute/bluesky';

const list = new Intl.ListFormat('en-US');

/**
 * "Followed by Alice, Bob, and 5 others you follow": up to two names, then
 * how many more of the people you follow follow them. Empty when there are none.
 */
export const formatKnownFollowers = (known: AppBskyActorDefs.KnownFollowers): string => {
	const named = known.followers.slice(0, 2);

	if (named.length === 0) {
		return '';
	}

	const names = named.map((f) => f.displayName || f.handle);
	const rest = known.count - named.length;

	if (rest > 0) {
		names.push(`${rest} ${rest === 1 ? 'other' : 'others'} you follow`);
	}

	return `Followed by ${list.format(names)}`;
};
