import type { AppBskyActorDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';
import { isCanonicalResourceUri } from '@atcute/lexicons/syntax';
import * as TID from '@atcute/tid';

import { dequal } from '~/utils/dequal';

import {
	type EmbeddingRule,
	type InteractionSettings,
	type ReplyRule,
	areQuotesDisabled,
	buildEmbeddingRules,
	buildGateRules,
	parseGateRules,
} from './interaction-settings';

/**
 * Reading and editing the raw list of account preferences.
 *
 * `putPreferences` replaces the whole list, so edits take the full list and
 * return a full list: members that we don't use, don't recognise, or that carry
 * extra fields have to come out the other side unchanged.
 */

export type MutedWord = AppBskyActorDefs.MutedWord;

/** A member of the preferences list, possibly of a type we don't know about. */
export interface RawPreference {
	$type: string;
	[key: string]: unknown;
}

export type LabelVisibility = 'ignore' | 'warn' | 'hide';
export type LabelVisibilityMapping = Record<string, LabelVisibility | undefined>;

/** The account preferences that this app uses. */
export interface AccountPreferences {
	/** Labelers the account subscribes to. Bluesky's own always applies and isn't listed. */
	labelers: Did[];
	/** Visibility of global labels. Missing means that the account never changed it. */
	labels: LabelVisibilityMapping;
	/** Visibility of labels defined by a labeler, including ones no longer subscribed to. */
	labelerLabels: Record<Did, LabelVisibilityMapping | undefined>;
	/** The adult content switch, off unless the account turned it on. */
	adultContentEnabled: boolean;
	/** Muted words, including expired ones. */
	mutedWords: MutedWord[];
	/** Hide verification badges next to names. */
	hideVerificationBadges: boolean;
	/** Who can interact with new posts. Missing means that the account never chose. */
	interactionDefaults: InteractionSettings | undefined;
}

/**
 * Changes one thing in the list. Has to be repeatable, as it's applied to the
 * cached list first and then to the one freshly read from the server. Returning
 * the same list means there's nothing to save.
 */
export type PreferencesEdit = (prefs: RawPreference[]) => RawPreference[];

const TYPE_ADULT_CONTENT = 'app.bsky.actor.defs#adultContentPref';
const TYPE_CONTENT_LABEL = 'app.bsky.actor.defs#contentLabelPref';
const TYPE_INTERACTION = 'app.bsky.actor.defs#postInteractionSettingsPref';
const TYPE_LABELERS = 'app.bsky.actor.defs#labelersPref';
const TYPE_MUTED_WORDS = 'app.bsky.actor.defs#mutedWordsPref';
const TYPE_SAVED_FEEDS = 'app.bsky.actor.defs#savedFeedsPrefV2';
const TYPE_VERIFICATION = 'app.bsky.actor.defs#verificationPrefs';

const USED_TYPES = new Set([
	TYPE_ADULT_CONTENT,
	TYPE_CONTENT_LABEL,
	TYPE_INTERACTION,
	TYPE_LABELERS,
	TYPE_MUTED_WORDS,
	TYPE_VERIFICATION,
]);

/** Global labels that were renamed, keyed by their current name. */
const LEGACY_LABELS = new Map([
	['graphic-media', 'gore'],
	['porn', 'nsfw'],
	['sexual', 'suggestive'],
]);

/**
 * Whether we use this member. Others aren't kept in browser storage, as the list
 * can contain things like the account owner's birth date.
 */
export const isUsedPreference = (pref: RawPreference): boolean => {
	return USED_TYPES.has(pref.$type);
};

// #region Validation

type Predicate = (pref: RawPreference) => boolean;

const isObject = (value: unknown): value is Record<string, unknown> => {
	return typeof value === 'object' && value !== null;
};

const isAdultContent: Predicate = (pref) => {
	return pref.$type === TYPE_ADULT_CONTENT && typeof pref.enabled === 'boolean';
};

const isContentLabel: Predicate = (pref) => {
	return (
		pref.$type === TYPE_CONTENT_LABEL &&
		typeof pref.label === 'string' &&
		typeof pref.visibility === 'string' &&
		(pref.labelerDid === undefined || typeof pref.labelerDid === 'string')
	);
};

const isInteraction: Predicate = (pref) => {
	const isRules = (value: unknown) => value === undefined || (Array.isArray(value) && value.every(isObject));

	return (
		pref.$type === TYPE_INTERACTION &&
		isRules(pref.threadgateAllowRules) &&
		isRules(pref.postgateEmbeddingRules)
	);
};

const isLabelers: Predicate = (pref) => {
	return pref.$type === TYPE_LABELERS && Array.isArray(pref.labelers);
};

const isMutedWords: Predicate = (pref) => {
	return pref.$type === TYPE_MUTED_WORDS && Array.isArray(pref.items);
};

const isVerification: Predicate = (pref) => {
	return pref.$type === TYPE_VERIFICATION;
};

const isLabelerItem = (item: unknown): item is { did: Did } => {
	return isObject(item) && typeof item.did === 'string';
};

const isMutedWord = (item: unknown): item is MutedWord => {
	return isObject(item) && typeof item.value === 'string' && Array.isArray(item.targets);
};

// #endregion

// #region Reading

const parseVisibility = (value: unknown): LabelVisibility | undefined => {
	switch (value) {
		case 'show':
			return 'ignore';
		case 'ignore':
		case 'warn':
		case 'hide':
			return value;
	}
};

// Label names come from other people, don't let them reach `Object.prototype`.
const createMapping = <T extends object>(): T => Object.create(null);

/** Where a type that should appear once appears several times, the last one wins. */
export const parsePreferences = (prefs: RawPreference[]): AccountPreferences => {
	const labelers = prefs.findLast(isLabelers)?.labelers as unknown[] | undefined;

	const labels = createMapping<LabelVisibilityMapping>();
	const labelerLabels = createMapping<AccountPreferences['labelerLabels']>();

	for (const pref of prefs) {
		if (!isContentLabel(pref)) {
			continue;
		}

		const visibility = parseVisibility(pref.visibility);
		if (visibility === undefined) {
			continue;
		}

		const did = pref.labelerDid as Did | undefined;
		const mapping = did ? (labelerLabels[did] ??= createMapping<LabelVisibilityMapping>()) : labels;

		mapping[pref.label as string] = visibility;
	}

	// Same as Bluesky's SDK: the old name wins, which is why edits write both.
	for (const [label, legacy] of LEGACY_LABELS) {
		labels[label] = labels[legacy] ?? labels[label];
		delete labels[legacy];

		if (labels[label] === undefined) {
			delete labels[label];
		}
	}

	return {
		labelers: [...new Set(labelers?.filter(isLabelerItem).map((item) => item.did))],
		labels: labels,
		labelerLabels: labelerLabels,
		adultContentEnabled: prefs.findLast(isAdultContent)?.enabled === true,
		mutedWords: getMutedWordItems(prefs).filter(isMutedWord),
		hideVerificationBadges: prefs.findLast(isVerification)?.hideBadges === true,
		interactionDefaults: parseInteractionDefaults(prefs),
	};
};

const parseInteractionDefaults = (prefs: RawPreference[]): InteractionSettings | undefined => {
	const pref = prefs.findLast(isInteraction);

	return (
		pref && {
			gate: parseGateRules(pref.threadgateAllowRules as ReplyRule[] | undefined),
			quotesDisabled: areQuotesDisabled(pref.postgateEmbeddingRules as EmbeddingRule[] | undefined),
		}
	);
};

/** A feed, list or the Following timeline that the account keeps in its preferences. */
export type SavedFeed =
	| { type: 'timeline'; value: 'following'; pinned: boolean }
	| { type: 'feed' | 'list'; value: string; pinned: boolean };

const isSavedFeeds: Predicate = (pref) => {
	return pref.$type === TYPE_SAVED_FEEDS && Array.isArray(pref.items);
};

const parseSavedFeed = (item: unknown): SavedFeed | undefined => {
	if (!isObject(item) || typeof item.pinned !== 'boolean' || typeof item.value !== 'string') {
		return;
	}

	const { type, value, pinned } = item;

	switch (type) {
		case 'timeline':
			// Following is the only timeline there is so far.
			return value === 'following' ? { type, value, pinned } : undefined;
		case 'feed':
		case 'list':
			// Anything else can make Bluesky reject the lookup for every feed with it.
			return isCanonicalResourceUri(value) ? { type, value, pinned } : undefined;
	}
};

/**
 * The account's saved feeds in its own order, pinned or not. Items of types we
 * don't know about are left out, as are repeats. The older `savedFeedsPref` is
 * ignored, as Bluesky's SDK converts it to this one.
 *
 * Not one of the members we use: the stored copy of the list leaves it out, so
 * this needs a copy freshly read from the server.
 */
export const parseSavedFeeds = (prefs: RawPreference[]): SavedFeed[] => {
	const items = prefs.findLast(isSavedFeeds)?.items as unknown[] | undefined;
	const seen = new Set<string>();

	return (items ?? []).map(parseSavedFeed).filter((item): item is SavedFeed => {
		if (item === undefined || seen.has(`${item.type} ${item.value}`)) {
			return false;
		}

		seen.add(`${item.type} ${item.value}`);
		return true;
	});
};

// #endregion

// #region Editing

/** Replaces every member of a type that should appear once, keeping its extra fields. */
const replaceSingle = (
	prefs: RawPreference[],
	type: string,
	isValid: Predicate,
	fields: Record<string, unknown>,
): RawPreference[] => {
	const existing = prefs.findLast(isValid);

	return [...prefs.filter((pref) => pref.$type !== type), { ...existing, $type: type, ...fields }];
};

export const setAdultContentEnabled = (enabled: boolean): PreferencesEdit => {
	return (prefs) => {
		if (prefs.findLast(isAdultContent)?.enabled === enabled) {
			return prefs;
		}

		return replaceSingle(prefs, TYPE_ADULT_CONTENT, isAdultContent, { enabled });
	};
};

export const setHideVerificationBadges = (hide: boolean): PreferencesEdit => {
	return (prefs) => {
		if ((prefs.findLast(isVerification)?.hideBadges === true) === hide) {
			return prefs;
		}

		return replaceSingle(prefs, TYPE_VERIFICATION, isVerification, { hideBadges: hide });
	};
};

/**
 * Saves only `changes`, as the rest of what was on screen can be out of date.
 * Accounts that never chose anything get the rest from `initial`.
 */
export const setInteractionDefaults = (
	changes: Partial<InteractionSettings>,
	initial: InteractionSettings,
): PreferencesEdit => {
	return (prefs) => {
		const existing = prefs.findLast(isInteraction);
		const current = parseInteractionDefaults(prefs);

		const { gate, quotesDisabled } = { ...(current ?? initial), ...changes };
		const allow = buildGateRules(gate);

		const sameGate = current && dequal(current.gate, parseGateRules(allow));
		const sameQuotes = current?.quotesDisabled === quotesDisabled;

		if (sameGate && sameQuotes) {
			return prefs;
		}

		const replaced = replaceSingle(prefs, TYPE_INTERACTION, isInteraction, {
			threadgateAllowRules: sameGate ? existing?.threadgateAllowRules : allow,
			postgateEmbeddingRules: sameQuotes
				? existing?.postgateEmbeddingRules
				: buildEmbeddingRules(quotesDisabled),
		});

		// Leaving the reply rules out is what lets everyone reply
		const pref = replaced[replaced.length - 1];
		for (const key of ['threadgateAllowRules', 'postgateEmbeddingRules']) {
			if (pref[key] === undefined) {
				delete pref[key];
			}
		}

		return replaced;
	};
};

export const addLabeler = (did: Did): PreferencesEdit => {
	return (prefs) => {
		const labelers = (prefs.findLast(isLabelers)?.labelers as unknown[] | undefined) ?? [];

		if (labelers.some((item) => isLabelerItem(item) && item.did === did)) {
			return prefs;
		}

		return replaceSingle(prefs, TYPE_LABELERS, isLabelers, { labelers: [...labelers, { did }] });
	};
};

export const removeLabeler = (did: Did): PreferencesEdit => {
	return (prefs) => {
		const labelers = (prefs.findLast(isLabelers)?.labelers as unknown[] | undefined) ?? [];
		const next = labelers.filter((item) => !(isLabelerItem(item) && item.did === did));

		if (next.length === labelers.length) {
			return prefs;
		}

		return replaceSingle(prefs, TYPE_LABELERS, isLabelers, { labelers: next });
	};
};

/**
 * Sets the visibility of a global label, or of a label defined by `labelerDid`.
 * `undefined` goes back to the label's default.
 */
export const setLabelVisibility = (
	label: string,
	visibility: LabelVisibility | undefined,
	labelerDid?: Did,
): PreferencesEdit => {
	const names = [label];

	const legacy = labelerDid === undefined ? LEGACY_LABELS.get(label) : undefined;
	if (legacy !== undefined) {
		names.push(legacy);
	}

	return (prefs) => {
		let next = prefs;

		for (const name of names) {
			const isTarget: Predicate = (pref) => {
				return isContentLabel(pref) && pref.label === name && pref.labelerDid === labelerDid;
			};

			const existing = next.findLast(isTarget);
			if (existing?.visibility === visibility) {
				continue;
			}

			next = next.filter((pref) => !isTarget(pref));

			if (visibility !== undefined) {
				next.push({
					...existing,
					$type: TYPE_CONTENT_LABEL,
					...(labelerDid !== undefined && { labelerDid }),
					label: name,
					visibility: visibility,
				});
			}
		}

		return next;
	};
};

/** The choices that can be made about a muted word. */
export interface MutedWordFields {
	value: string;
	/** Whether to look at tags only, rather than at the text as well */
	tagsOnly: boolean;
	/** Whether to leave out people that the account follows */
	excludeFollowing: boolean;
	/** ISO date, without one the word is muted until it's removed */
	expiresAt?: string | undefined;
}

export const getMutedWordFields = (word: MutedWord): MutedWordFields => {
	return {
		value: word.value,
		tagsOnly: !word.targets.includes('content'),
		excludeFollowing: word.actorTarget === 'exclude-following',
		expiresAt: word.expiresAt,
	};
};

/**
 * Same as Bluesky's SDK, except that it takes out every invisible character rather
 * than only the first few. Nothing might be left, such a word can't be muted.
 */
export const sanitizeMutedWordValue = (value: string): string => {
	return (
		value
			.trim()
			// Tags are muted without their hash, but leave the emoji that starts with one
			.replace(/^#(?!\ufe0f)/, '')
			.replace(/\r|\n|\u00ad|\u2060|\u200d|\u200c|\u200b/g, '')
	);
};

/**
 * Words keep whatever we don't know about, `changes` only has what should be
 * different. An `expiresAt` that's there but `undefined` takes the expiry off.
 */
const applyMutedWordFields = (word: MutedWord, changes: Partial<MutedWordFields>): MutedWord => {
	const current = getMutedWordFields(word);
	const next = { ...word };

	const value = sanitizeMutedWordValue(changes.value ?? '');
	if (value !== '' && changes.value !== current.value) {
		next.value = value;
	}

	if (changes.tagsOnly !== undefined && changes.tagsOnly !== current.tagsOnly) {
		const unknown = word.targets.filter((target) => target !== 'tag' && target !== 'content');
		// Like the official app, which always has `tag` in here
		next.targets = [...unknown, 'tag', ...(changes.tagsOnly ? [] : ['content'])];
	}

	if (changes.excludeFollowing !== undefined && changes.excludeFollowing !== current.excludeFollowing) {
		next.actorTarget = changes.excludeFollowing ? 'exclude-following' : 'all';
	}

	if ('expiresAt' in changes) {
		if (changes.expiresAt !== undefined) {
			next.expiresAt = changes.expiresAt as MutedWord['expiresAt'];
		} else {
			delete next.expiresAt;
		}
	}

	return next;
};

const getMutedWordItems = (prefs: RawPreference[]): unknown[] => {
	return (prefs.findLast(isMutedWords)?.items as unknown[] | undefined) ?? [];
};

/**
 * Words are found by their ID. Older ones that have none are found by their value,
 * like Bluesky's SDK does.
 *
 * Another app may have given them an ID since we last read them, in which case
 * everything else still has to be the same.
 *
 * `newId` is the one that an earlier change of ours may have given it.
 */
const findMutedWordIndex = (items: unknown[], word: MutedWord, newId?: string): number => {
	const findIndex = (predicate: (item: MutedWord) => boolean) => {
		return items.findIndex((item) => isMutedWord(item) && predicate(item));
	};

	const id = word.id || newId;
	const index = id ? findIndex((item) => item.id === id) : -1;
	if (index !== -1 || word.id) {
		return index;
	}

	// Several can have the same value, so prefer the one that's the same in everything
	const same = findIndex((item) => dequal({ ...item, id: undefined }, { ...word, id: undefined }));

	return same !== -1 ? same : findIndex((item) => !item.id && item.value === word.value);
};

/** Puts the changed word at `index`, or at the end if that's -1. */
const saveMutedWord = (
	prefs: RawPreference[],
	items: unknown[],
	index: number,
	word: MutedWord,
	changes: Partial<MutedWordFields>,
): RawPreference[] => {
	const next = applyMutedWordFields(word, changes);

	if (index !== -1 && dequal(next, items[index])) {
		return prefs;
	}

	return replaceSingle(prefs, TYPE_MUTED_WORDS, isMutedWords, {
		items: index !== -1 ? items.with(index, next) : [...items, next],
	});
};

/** IDs are in the same form as the ones from Bluesky's SDK. */
export const createMutedWordId = (): string => TID.now();

/**
 * Does nothing if there's nothing left of the value after {@link sanitizeMutedWordValue}.
 *
 * A failed save may still have reached the server. Use the same `id` when trying
 * again, so that the word isn't added twice.
 */
export const addMutedWord = (fields: MutedWordFields, id = createMutedWordId()): PreferencesEdit => {
	const word = applyMutedWordFields(
		{ id: id, value: '', targets: ['tag', 'content'], actorTarget: 'all' },
		fields,
	);

	return (prefs) => {
		if (word.value === '') {
			return prefs;
		}

		const items = getMutedWordItems(prefs);
		// Only by ID, as another word can have the same value
		const index = items.findIndex((item) => isMutedWord(item) && item.id === id);

		return saveMutedWord(prefs, items, index, index !== -1 ? (items[index] as MutedWord) : word, fields);
	};
};

/**
 * Saves the word with these changes, which puts it back if another app removed it
 * in the meantime.
 *
 * Older words are given `newId`, as they can't be found by a value that changes.
 * Use the same one when trying again, see {@link addMutedWord}.
 */
export const updateMutedWord = (
	word: MutedWord,
	changes: Partial<MutedWordFields>,
	newId = createMutedWordId(),
): PreferencesEdit => {
	return (prefs) => {
		if (Object.keys(changes).length === 0) {
			return prefs;
		}

		const items = getMutedWordItems(prefs);
		const index = findMutedWordIndex(items, word, newId);
		const existing = index !== -1 ? (items[index] as MutedWord) : word;

		return saveMutedWord(prefs, items, index, { ...existing, id: existing.id || newId }, changes);
	};
};

/** Pass the `newId` that was used for {@link updateMutedWord}, if there was one. */
export const removeMutedWord = (word: MutedWord, newId?: string): PreferencesEdit => {
	return (prefs) => {
		const items = getMutedWordItems(prefs);
		const index = findMutedWordIndex(items, word, newId);

		if (index === -1) {
			return prefs;
		}

		return replaceSingle(prefs, TYPE_MUTED_WORDS, isMutedWords, { items: items.toSpliced(index, 1) });
	};
};

// #endregion
