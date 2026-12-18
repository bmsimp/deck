import type { Did } from '@atcute/lexicons';

import { DEFAULT_MODERATION_LABELER } from '../globals/defaults';
import type { AccountPreferences, LabelVisibility, LabelVisibilityMapping } from '../preferences';

import {
	type DeviceModerationOptions,
	FlagsAdultOnly,
	type LabelDefinition,
	type LabelPreference,
	type LabelPreferenceMapping,
	type ModerationOptions,
	type ModerationService,
	PreferenceHide,
	PreferenceIgnore,
	PreferenceWarn,
} from '.';

/** How many labelers an account can add, Bluesky's own isn't counted. */
export const MAX_LABELERS = 20;

const VISIBILITY_TO_PREFERENCE: Record<LabelVisibility, LabelPreference> = {
	ignore: PreferenceIgnore,
	warn: PreferenceWarn,
	hide: PreferenceHide,
};

const PREFERENCE_TO_VISIBILITY: Record<LabelPreference, LabelVisibility> = {
	[PreferenceIgnore]: 'ignore',
	[PreferenceWarn]: 'warn',
	[PreferenceHide]: 'hide',
};

export const toLabelPreference = (visibility: LabelVisibility | undefined): LabelPreference | undefined => {
	return visibility && VISIBILITY_TO_PREFERENCE[visibility];
};

export const toLabelVisibility = (pref: LabelPreference | undefined): LabelVisibility | undefined => {
	return pref && PREFERENCE_TO_VISIBILITY[pref];
};

const toPreferenceMapping = (mapping: LabelVisibilityMapping | undefined): LabelPreferenceMapping => {
	// Label names come from other people, don't let them reach `Object.prototype`.
	const next: LabelPreferenceMapping = Object.create(null);

	for (const label in mapping) {
		next[label] = toLabelPreference(mapping[label]);
	}

	return next;
};

/**
 * Labelers that apply to an account. Bluesky's own always does, and comes first
 * even if the account happens to list it.
 */
export const getAccountLabelers = (prefs: AccountPreferences | undefined): Did[] => {
	return [...new Set<Did>([DEFAULT_MODERATION_LABELER, ...(prefs?.labelers ?? [])])];
};

/** Whether the adult content switch keeps this label on hide, whatever its preference. */
export const isLabelLocked = (def: LabelDefinition, prefs: AccountPreferences | undefined): boolean => {
	return !!(def.f & FlagsAdultOnly) && !prefs?.adultContentEnabled;
};

export const isLabelerLimitReached = (prefs: AccountPreferences | undefined): boolean => {
	// Not counting Bluesky's own
	return getAccountLabelers(prefs).length - 1 >= MAX_LABELERS;
};

/** Which of these labelers don't apply to an account. */
export const getMissingLabelers = (
	labelers: ModerationService[],
	prefs: AccountPreferences,
): ModerationService[] => {
	const dids = getAccountLabelers(prefs);
	return labelers.filter((labeler) => !dids.includes(labeler.did));
};

/** Stands in for a labeler whose definitions we don't have. */
export const createUnknownLabeler = (did: Did): ModerationService => {
	return {
		did: did,
		profile: {
			handle: did === DEFAULT_MODERATION_LABELER ? 'moderation.bsky.app' : did,
		},
		prefs: {},
		vals: [],
		defs: {},
	};
};

/**
 * Combines an account's preferences with the settings of this device. Without
 * preferences, the account gets Bluesky's defaults.
 */
export const createModerationOptions = (
	uid: Did,
	prefs: AccountPreferences | undefined,
	device: DeviceModerationOptions,
	getLabeler: (did: Did) => ModerationService | undefined,
): ModerationOptions => {
	const labels = toPreferenceMapping(prefs?.labels);
	// Content can still have the old name, while preferences only go by the new one
	labels.gore = labels['graphic-media'];

	return {
		uid: uid,
		adultContentEnabled: prefs?.adultContentEnabled ?? false,
		labels: labels,
		mutedWords: prefs?.mutedWords ?? [],
		services: getAccountLabelers(prefs).map((did) => ({
			...(getLabeler(did) ?? createUnknownLabeler(did)),
			prefs: toPreferenceMapping(prefs?.labelerLabels[did]),
		})),

		keywords: device.keywords,
		hideReposts: device.hideReposts,
		tempMutes: device.tempMutes,
	};
};
