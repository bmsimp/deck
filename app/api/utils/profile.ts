import type { AppBskyActorDefs, AppBskyActorProfile } from '@atcute/bluesky';

import { safeUrlParse } from '../richtext/renderer';

const TRIM_HOST_RE = /^www\./;

/**
 * Returns the text to show for a profile link: its title, or the destination's
 * domain when there's no title. Returns null for links that shouldn't be shown:
 * anything other than an http(s) URL, and links that carry labels.
 */
export const getProfileLinkLabel = (link: AppBskyActorDefs.ProfileLinkView): string | null => {
	const url = safeUrlParse(link.url);

	if (!url || link.labels?.length) {
		return null;
	}

	return link.title?.trim() || url.hostname.replace(TRIM_HOST_RE, '').toLowerCase();
};

/**
 * Returns a copy of the profile record with its pronouns set to the trimmed
 * text, or with the pronouns field removed when the text is blank.
 */
export const withPronouns = (record: AppBskyActorProfile.Main, text: string): AppBskyActorProfile.Main => {
	const { pronouns: _, ...rest } = record;
	const pronouns = text.trim();

	return pronouns ? { ...rest, pronouns } : rest;
};
