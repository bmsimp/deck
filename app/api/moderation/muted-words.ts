import type { AppBskyFeedDefs, AppBskyFeedPost, AppBskyRichtextFacet } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import type { MutedWord } from '../preferences';

import { CauseMutedKeyword, type ModerationCause, type ModerationOptions, PreferenceHide } from '.';

type PostRecord = AppBskyFeedPost.Main;

/**
 * Finding muted words in posts.
 *
 * This is a port of what Bluesky's SDK does, so that an account's muted words
 * hide the same posts here as in the official app. Don't "fix" odd results here
 * without checking what the SDK does with them. The one difference is that expiry
 * dates are compared as dates rather than as text. Last compared on 2026-12-17:
 *
 * - `matchesText`: https://github.com/bluesky-social/atproto/blob/main/packages/api/src/moderation/mutewords.ts
 * - `getTexts`: `matchAllMuteWords` in https://github.com/bluesky-social/atproto/blob/main/packages/api/src/moderation/subjects/post.ts
 */

/** What muted words are looked for in. */
export interface MutedWordSubject {
	record: PostRecord;
	/** The embed as the server shows it, which is where quoted posts are */
	embed: AppBskyFeedDefs.PostView['embed'];
	/** Whether the viewer follows the author */
	following: boolean;
}

// #region Matching

/** Languages that don't use spaces, or not in a way that helps with finding words. */
const LANGUAGES_WITHOUT_SPACES = ['ja', 'zh', 'ko', 'th', 'vi'];

const LEADING_TRAILING_PUNCTUATION_RE = /(?:^\p{P}+|\p{P}+$)/gu;
const SPACE_OR_PUNCTUATION_RE = /\s|\p{P}/u;
const PUNCTUATION_RE = /\p{P}+/u;
const PUNCTUATION_GLOBAL_RE = /\p{P}+/gu;

/** A piece of text, along with what decides how it's matched. */
interface Text {
	text: string;
	tags?: string[];
	facets?: AppBskyRichtextFacet.Main[];
	languages?: string[];
	/** Whether the viewer follows who this text is attributed to */
	following: boolean;
}

/** Both are expected to be in lowercase. */
const matchesText = (value: string, text: string, hasSpaces: boolean): boolean => {
	if ((value.length === 1 || !hasSpaces) && text.includes(value)) {
		return true;
	}

	if (value.length > text.length) {
		return false;
	}

	if (value === text) {
		return true;
	}

	if (SPACE_OR_PUNCTUATION_RE.test(value) && text.includes(value)) {
		return true;
	}

	for (const word of text.split(/\s/)) {
		if (word === value) {
			return true;
		}

		// Punctuation within a word stays, as in `s@ssy`
		const trimmed = word.replace(LEADING_TRAILING_PUNCTUATION_RE, '');

		if (trimmed === value) {
			return true;
		}

		if (value.length > trimmed.length || !PUNCTUATION_RE.test(trimmed)) {
			continue;
		}

		// `and/or` shouldn't match `andor`, and nothing after it gets looked at
		if (trimmed.includes('/')) {
			return false;
		}

		const spaced = trimmed.replace(PUNCTUATION_GLOBAL_RE, ' ');

		if (
			spaced === value ||
			spaced.replace(/\s/g, '') === value ||
			trimmed.split(PUNCTUATION_RE).includes(value)
		) {
			return true;
		}
	}

	return false;
};

const getTags = ({ tags = [], facets = [] }: Text): string[] => {
	const inline = facets.flatMap((facet) => {
		return (facet.features ?? []).flatMap((feature) => {
			return feature.$type === 'app.bsky.richtext.facet#tag' ? feature.tag : [];
		});
	});

	return [...tags, ...inline].map((tag) => tag.toLowerCase());
};

/** Expired words stay in the account's preferences, but no longer do anything. */
export const isMutedWordExpired = (word: MutedWord, now = Date.now()): boolean => {
	return word.expiresAt !== undefined && Date.parse(word.expiresAt) < now;
};

const findInText = (words: MutedWord[], source: Text): MutedWord | undefined => {
	const text = source.text.toLowerCase();
	const tags = getTags(source);
	const hasSpaces = !LANGUAGES_WITHOUT_SPACES.includes(source.languages?.[0] ?? '');

	return words.find((word) => {
		if (word.actorTarget === 'exclude-following' && source.following) {
			return false;
		}

		const value = word.value.toLowerCase();

		// Tags are covered whatever the word targets
		return tags.includes(value) || (word.targets.includes('content') && matchesText(value, text, hasSpaces));
	});
};

// #endregion

// #region Texts of a post

type Embed = PostRecord['embed'] | AppBskyFeedDefs.PostView['embed'];

const getPostText = (record: PostRecord, following: boolean): Text => {
	return {
		text: record.text ?? '',
		tags: record.tags,
		facets: record.facets,
		languages: record.langs,
		following: following,
	};
};

/** Descriptions of images, for both the embeds in records and the ones from the server. */
const getAltTexts = (embed: Embed, languages: string[] | undefined, following: boolean): Text[] => {
	let images: { alt?: string }[] | undefined;

	switch (embed?.$type) {
		case 'app.bsky.embed.images':
		case 'app.bsky.embed.images#view':
			images = embed.images;
			break;
		case 'app.bsky.embed.gallery':
		case 'app.bsky.embed.gallery#view':
			images = embed.items;
			break;
	}

	return (images ?? []).map(({ alt = '' }) => ({ text: alt, languages, following }));
};

const getLinkText = (embed: Embed, following: boolean): Text[] => {
	if (embed?.$type === 'app.bsky.embed.external' || embed?.$type === 'app.bsky.embed.external#view') {
		const { title, description } = embed.external;
		return [{ text: `${title} ${description}`, following }];
	}

	return [];
};

const getTexts = ({ record, embed, following }: MutedWordSubject): Text[] => {
	const texts = [
		getPostText(record, following),
		...getAltTexts(record.embed, record.langs, following),
		...getLinkText(embed, following),
	];

	if (embed?.$type === 'app.bsky.embed.record#view') {
		const quote = embed.record;

		if (quote.$type === 'app.bsky.embed.record#viewRecord') {
			const quoted = quote.value as PostRecord;
			const quotedEmbed = quoted.embed;
			const quotedFollowing = !!quote.author.viewer?.following;

			texts.push(
				getPostText(quoted, quotedFollowing),
				...getAltTexts(quotedEmbed, quoted.langs, quotedFollowing),
				...getLinkText(quotedEmbed, quotedFollowing),
			);

			if (quotedEmbed?.$type === 'app.bsky.embed.recordWithMedia') {
				texts.push(
					...getAltTexts(quotedEmbed.media, undefined, quotedFollowing),
					...getLinkText(quotedEmbed.media, quotedFollowing),
				);
			}
		}
	} else if (embed?.$type === 'app.bsky.embed.recordWithMedia#view') {
		const quote = embed.record.record;

		if (quote.$type === 'app.bsky.embed.record#viewRecord') {
			// The SDK goes by the quoted author here, even though the media isn't theirs
			const quotedFollowing = !!quote.author.viewer?.following;

			texts.push(
				getPostText(quote.value as PostRecord, quotedFollowing),
				...getAltTexts(embed.media, record.langs, quotedFollowing),
				...getLinkText(embed.media, quotedFollowing),
			);
		}
	}

	return texts;
};

// #endregion

/** The muted word that a post has to be hidden for, if any. */
export const findMutedWord = (words: MutedWord[], subject: MutedWordSubject): MutedWord | undefined => {
	const now = Date.now();
	const active = words.filter((word) => !isMutedWordExpired(word, now));

	if (active.length === 0) {
		return;
	}

	for (const text of getTexts(subject)) {
		const word = findInText(active, text);

		if (word) {
			return word;
		}
	}
};

/** Works like a keyword filter that's set to hide, but never for the account's own posts. */
export const decideMutedWordModeration = (
	accu: ModerationCause[],
	authorDid: Did,
	subject: MutedWordSubject,
	opts: ModerationOptions,
) => {
	const word = authorDid !== opts.uid ? findMutedWord(opts.mutedWords, subject) : undefined;

	if (word) {
		accu.push({ t: CauseMutedKeyword, p: 6, n: `Muted word: ${word.value}`, v: PreferenceHide });
	}
};
