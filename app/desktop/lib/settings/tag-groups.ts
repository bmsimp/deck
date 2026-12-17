import { getUtf8Length } from '~/api/richtext/composer';
import { graphemeLen } from '~/api/richtext/intl';

import type { TagGroup } from '~/desktop/globals/settings';

// Limits for `tags` in the `app.bsky.feed.post` lexicon
export const MAX_POST_TAGS = 8;
const MAX_TAG_GRAPHEMES = 64;
const MAX_TAG_BYTES = 640;

export const isValidTag = (tag: string): boolean => {
	return tag.length > 0 && graphemeLen(tag) <= MAX_TAG_GRAPHEMES && getUtf8Length(tag) <= MAX_TAG_BYTES;
};

/** Returns the tags of a group that can still be added to a post having `existing` tags. */
export const getAddableTags = (existing: string[], groupTags: string[], limit: number): string[] => {
	// Bluesky matches hashtags regardless of case
	const seen = new Set(existing.map((tag) => tag.toLowerCase()));
	const addable: string[] = [];

	for (const tag of groupTags) {
		if (existing.length + addable.length >= limit) {
			break;
		}

		const key = tag.toLowerCase();

		if (!seen.has(key)) {
			seen.add(key);
			addable.push(tag);
		}
	}

	return addable;
};

/**
 * Saves a new group, or replaces the one called `previousName`. Returns false
 * without saving if another group already has the name.
 */
export const saveTagGroup = (
	groups: TagGroup[],
	previousName: string | undefined,
	group: TagGroup,
): boolean => {
	if (group.name !== previousName && groups.some(({ name }) => name === group.name)) {
		return false;
	}

	const index = groups.findIndex(({ name }) => name === previousName);

	if (index !== -1) {
		groups[index] = group;
	} else {
		groups.push(group);
	}

	return true;
};
