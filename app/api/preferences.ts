import type { AppBskyActorDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

/**
 * Reading and editing the raw list of account preferences.
 *
 * `putPreferences` replaces the whole list, so edits take the full list and
 * return a full list: members that we don't use, don't recognise, or that carry
 * extra fields have to come out the other side unchanged.
 */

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
	mutedWords: AppBskyActorDefs.MutedWord[];
	/** Hide verification badges next to names. */
	hideVerificationBadges: boolean;
}

/**
 * Changes one thing in the list. Has to be repeatable, as it's applied to the
 * cached list first and then to the one freshly read from the server. Returning
 * the same list means there's nothing to save.
 */
export type PreferencesEdit = (prefs: RawPreference[]) => RawPreference[];

const TYPE_ADULT_CONTENT = 'app.bsky.actor.defs#adultContentPref';
const TYPE_CONTENT_LABEL = 'app.bsky.actor.defs#contentLabelPref';
const TYPE_LABELERS = 'app.bsky.actor.defs#labelersPref';
const TYPE_MUTED_WORDS = 'app.bsky.actor.defs#mutedWordsPref';
const TYPE_VERIFICATION = 'app.bsky.actor.defs#verificationPrefs';

const USED_TYPES = new Set([
	TYPE_ADULT_CONTENT,
	TYPE_CONTENT_LABEL,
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

const isMutedWord = (item: unknown): item is AppBskyActorDefs.MutedWord => {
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
	const mutedWords = prefs.findLast(isMutedWords)?.items as unknown[] | undefined;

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
		mutedWords: mutedWords?.filter(isMutedWord) ?? [],
		hideVerificationBadges: prefs.findLast(isVerification)?.hideBadges === true,
	};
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

// #endregion
