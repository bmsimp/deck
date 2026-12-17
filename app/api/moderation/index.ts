import type { ComAtprotoLabelDefs } from '@atcute/atproto';
import type { Did } from '@atcute/lexicons';

import type { MutedWord } from '../preferences';

type Label = ComAtprotoLabelDefs.Label;

/** Ignore this label */
export const PreferenceIgnore = 1;
/** Warn when viewing content with this label present */
export const PreferenceWarn = 2;
/** Hide content if this label is present */
export const PreferenceHide = 3;

export type LabelPreference = 1 | 2 | 3;
export type KeywordPreference = 1 | 2 | 3;

/** Don't blur any parts of the content */
export const BlurNone = 0;
/** Only blur the media present in the content */
export const BlurMedia = 1;
/** Blur the entire content */
export const BlurContent = 2;
/** Special blur value, guaranteed blurring of profile and content */
export const BlurForced = 3;

export type LabelBlur = 0 | 1 | 2 | 3;

/** Don't inform the user */
export const SeverityNone = 0;
/** Lightly inform the user about this label's presence */
export const SeverityInform = 1;
/** Alert the user about this label's presence */
export const SeverityAlert = 2;

export type LabelSeverity = 0 | 1 | 2;

/** No flags are present */
export const FlagsNone = 0;
/** Don't allow blurred content to be expanded */
export const FlagsForced = 1 << 0;
/** Don't apply label to self */
export const FlagsNoSelf = 1 << 1;
/** Label is adult-only. */
export const FlagsAdultOnly = 1 << 2;

/** Label is intended for content */
export const TargetContent = 0;
/** Label is intended for profile itself */
export const TargetProfile = 1;
/** Label is intended for the whole account */
export const TargetAccount = 2;

export type LabelTarget = 0 | 1 | 2;

/** Concerns viewing a post in full */
export const ContextContentView = 0;
/** Concerns the media of a post */
export const ContextContentMedia = 1;
/** Concerns post feed */
export const ContextContentList = 2;
/** Concerns viewing a profile in full */
export const ContextProfileView = 3;
/** Concerns avatar and banner of a profile */
export const ContextProfileMedia = 4;
/** Concerns profile listing (follows, liked by, reposted by, etc...) */
export const ContextProfileList = 5;

export type ModerationContext = 0 | 1 | 2 | 3 | 4 | 5;

/** Label should cause blurring */
const BehaviorBlur = 0;
/** Label should cause blurring if it has the adult flag, fallback to alert/inform if it isn't */
const BehaviorBlurIfAdultOrAlert = 1;
/** Label should be alerted/informed */
const BehaviorAlertOrInform = 2;

type ModerationBehavior = 0 | 1 | 2;

export interface LabelLocale {
	/** Locale code */
	i: string;
	/** Label name */
	n: string;
	/** Label description */
	d: string;
}

export interface LabelDefinition {
	/** Label identifier */
	i: string;
	/** Default preference value */
	d: LabelPreference;
	/** How the content should be blurred */
	b: LabelBlur;
	/** How the content should be informed */
	s: LabelSeverity;
	/** Additional flags for the label */
	f: number;
	/** Descriptions for the label */
	l: LabelLocale[];
}

export type LabelDefinitionMapping = Record<string, LabelDefinition>;
export type LabelPreferenceMapping = Record<string, LabelPreference | undefined>;

export const GLOBAL_LABELS: LabelDefinitionMapping = {
	'!hide': {
		i: '!hide',
		d: PreferenceHide,
		b: BlurForced,
		s: SeverityNone,
		f: FlagsForced | FlagsNoSelf,
		l: [{ i: 'en', n: `Hidden by moderators`, d: `` }],
	},
	'!warn': {
		i: '!warn',
		d: PreferenceWarn,
		b: BlurForced,
		s: SeverityAlert,
		f: FlagsNoSelf,
		l: [{ i: 'en', n: `Content warning`, d: `` }],
	},
	porn: {
		i: 'porn',
		d: PreferenceHide,
		b: BlurMedia,
		s: SeverityNone,
		f: FlagsAdultOnly,
		l: [{ i: 'en', n: `Adult content`, d: `Erotic nudity or explicit sexual activity` }],
	},
	sexual: {
		i: 'sexual',
		d: PreferenceWarn,
		b: BlurMedia,
		s: SeverityNone,
		f: FlagsAdultOnly,
		l: [{ i: 'en', n: `Sexually suggestive`, d: `Not pornographic but sexual in nature` }],
	},
	'graphic-media': {
		i: 'graphic-media',
		d: PreferenceWarn,
		b: BlurMedia,
		s: SeverityNone,
		f: FlagsAdultOnly,
		l: [{ i: 'en', n: `Graphic media`, d: `Disturbing content` }],
	},
	// Old name of `graphic-media`, still around on older content
	gore: {
		i: 'gore',
		d: PreferenceWarn,
		b: BlurMedia,
		s: SeverityNone,
		f: FlagsAdultOnly,
		l: [{ i: 'en', n: `Graphic media`, d: `Disturbing content` }],
	},
	nudity: {
		i: 'nudity',
		d: PreferenceIgnore,
		b: BlurMedia,
		s: SeverityNone,
		f: FlagsNone,
		l: [{ i: 'en', n: `Nudity`, d: `Artistic or non-erotic nudity` }],
	},
};

type LabelBehavioralMapping = {
	[K in LabelBlur]: { [K in LabelTarget]: { [K in ModerationContext]?: ModerationBehavior } };
};

const LABEL_BEHAVIORAL_MAPPING: LabelBehavioralMapping = {
	[BlurForced]: {
		[TargetAccount]: {
			[ContextProfileList]: BehaviorBlur,
			[ContextProfileView]: BehaviorBlur,
			[ContextProfileMedia]: BehaviorBlur,
			[ContextContentList]: BehaviorBlur,
			[ContextContentView]: BehaviorBlur,
		},
		[TargetProfile]: {
			[ContextProfileList]: BehaviorBlur,
			[ContextProfileView]: BehaviorBlur,
			[ContextProfileMedia]: BehaviorBlur,
		},
		[TargetContent]: {
			[ContextContentList]: BehaviorBlur,
			[ContextContentView]: BehaviorBlur,
		},
	},
	[BlurContent]: {
		[TargetAccount]: {
			[ContextProfileList]: BehaviorAlertOrInform,
			[ContextProfileView]: BehaviorAlertOrInform,
			[ContextContentList]: BehaviorBlur,
			[ContextContentView]: BehaviorBlurIfAdultOrAlert,
		},
		[TargetProfile]: {
			[ContextProfileList]: BehaviorAlertOrInform,
			[ContextProfileView]: BehaviorAlertOrInform,
		},
		[TargetContent]: {
			[ContextContentList]: BehaviorBlur,
			[ContextContentView]: BehaviorBlurIfAdultOrAlert,
		},
	},
	[BlurMedia]: {
		[TargetAccount]: {
			[ContextProfileList]: BehaviorAlertOrInform,
			[ContextProfileView]: BehaviorAlertOrInform,
			[ContextProfileMedia]: BehaviorBlur,
		},
		[TargetProfile]: {
			[ContextProfileList]: BehaviorAlertOrInform,
			[ContextProfileView]: BehaviorAlertOrInform,
			[ContextProfileMedia]: BehaviorBlur,
		},
		[TargetContent]: {
			[ContextContentMedia]: BehaviorBlur,
		},
	},
	[BlurNone]: {
		[TargetAccount]: {
			[ContextProfileList]: BehaviorAlertOrInform,
			[ContextProfileView]: BehaviorAlertOrInform,
			[ContextContentList]: BehaviorAlertOrInform,
			[ContextContentView]: BehaviorAlertOrInform,
		},
		[TargetProfile]: {
			[ContextProfileList]: BehaviorAlertOrInform,
			[ContextProfileView]: BehaviorAlertOrInform,
		},
		[TargetContent]: {
			[ContextContentList]: BehaviorAlertOrInform,
			[ContextContentView]: BehaviorAlertOrInform,
		},
	},
};

export const getLocalizedLabel = (label: LabelDefinition): LabelLocale => {
	// Get English definitions first before giving up
	const locales = label.l;

	return locales.length > 0
		? locales.find(({ i }) => i.split('-')[0] === 'en') || locales[0]
		: { i: 'en', n: label.i, d: `` };
};

export const CauseLabel = 0;
export const CauseMutedPermanent = 1;
export const CauseMutedTemporary = 2;
export const CauseMutedKeyword = 3;

export type ModerationCauseType = 0 | 1 | 2 | 3;

interface BaseModerationCause {
	/** Cause type */
	t: ModerationCauseType;
	/** Cause priority */
	p: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
}

export interface LabelModerationCause {
	t: typeof CauseLabel;
	p: 1 | 2 | 5 | 7 | 8;

	/** Target of the label */
	k: LabelTarget;

	/** Label source, self-label if empty */
	s: ModerationService | undefined;
	/** Whether label definition is global or not (also true for nonexistent definitions) */
	g: boolean;

	/** Label object */
	l: Label;
	/** Label definition */
	d: LabelDefinition;
	/** Preference in effect for this label */
	v: LabelPreference;
	/** Blurred content can't be expanded, because of the label itself or the adult content switch */
	n: boolean;
	/** It's the viewer's own content, which never gets filtered or kept from being expanded */
	m: boolean;
}

export interface MutedPermanentModerationCause extends BaseModerationCause {
	t: typeof CauseMutedPermanent;
	p: 6;
}

export interface MutedTemporaryModerationCause extends BaseModerationCause {
	t: typeof CauseMutedTemporary;
	p: 6;

	/** Temporary mute duration */
	d: number;
}

export interface MutedKeywordModerationCause extends BaseModerationCause {
	t: typeof CauseMutedKeyword;
	p: 6;

	/** Tells which keyword filter or muted word is in effect */
	n: string;
	/** What the keyword filter is set to, muted words always hide */
	v: KeywordPreference;
}

export type ModerationCause =
	| LabelModerationCause
	| MutedPermanentModerationCause
	| MutedTemporaryModerationCause
	| MutedKeywordModerationCause;

export type KeywordFilterMatcher = [keyword: string, whole: boolean];

export interface KeywordFilter {
	// Only these properties are ever used during actual filtering
	name: string;
	pref: KeywordPreference;
	match: string;
	noFollows: boolean;

	// These are used in the preferences UI
	id: string;
	expires: number | undefined;
	matchers: KeywordFilterMatcher[];
}

export interface ServiceProfile {
	avatar?: string;
	handle: string;
	displayName?: string;
	description?: string;
	indexedAt?: number;
}

export interface ModerationService {
	/** DID of the service */
	did: Did;
	/** Only used by older versions of the app: whether it should apply takedowns from this service */
	redact?: boolean;
	/** Information about this service */
	profile: ServiceProfile;
	/** Preferences for service-defined labels */
	prefs: LabelPreferenceMapping;
	/** Labels that this service claims to provide */
	vals: string[];
	/** Labels defined by this service */
	defs: LabelDefinitionMapping;
	/** Record indexed at */
	indexedAt?: number;
	/** Wasn't found during automatic update */
	deleted?: boolean;
}

/** Moderation settings shared by every account on this device. */
export interface DeviceModerationOptions {
	/** Keyword filters */
	keywords: KeywordFilter[];

	/** Hide reposts by these users from the timeline */
	hideReposts: Did[];
	/** Temporarily hide posts by these users from the timeline */
	tempMutes: { [user: Did]: number | undefined };
}

/** Everything that decides how content looks to one account. */
export interface ModerationOptions extends DeviceModerationOptions {
	_filtersCache?: [raw: string, match: RegExp][];

	/** Account that's viewing the content */
	uid: Did;
	/** Whether adult-only labels follow their own preference, or always hide */
	adultContentEnabled: boolean;
	/** Preferences for global-defined labels */
	labels: LabelPreferenceMapping;
	/** Words muted by the account, including expired ones */
	mutedWords: MutedWord[];
	/** Labelers that apply to the account, always includes Bluesky's own */
	services: ModerationService[];
}

/** Follows what Bluesky's own SDK does, so that content looks the same as in the official app. */
export const decideLabelModeration = (
	accu: ModerationCause[],
	target: LabelTarget,
	labels: Label[] | undefined,
	userDid: Did,
	opts: ModerationOptions,
) => {
	if (labels /* && labels.length > 0 */) {
		const globalPrefs = opts.labels;
		const services = Object.fromEntries(opts.services.map((service) => [service.did, service]));

		for (let i = 0, il = labels.length; i < il; i++) {
			const label = labels[i];

			const val = label.val;
			const src = label.src;

			const isSelfLabeled = src === userDid;
			const isSystem = val[0] === '!';

			// A labeler can label itself, that's no different from other self-labels
			const service: ModerationService | undefined = !isSelfLabeled ? services[src] : undefined;

			let def: LabelDefinition | undefined = GLOBAL_LABELS[val];
			let isGlobalDef = true;

			if (!isSystem && service && val in service.defs) {
				isGlobalDef = false;
				def = service.defs[val];
			}

			// skip if:
			// - we don't have the definitions for this label value
			// - this is self-labeled, and the definition says it can't be used for it
			// - it's from a labeler that the account isn't subscribed to
			if (!def || (isSelfLabeled ? def.f & FlagsNoSelf : !service)) {
				continue;
			}

			const isAdultDisabled = !!(def.f & FlagsAdultOnly) && !opts.adultContentEnabled;
			const isForced = !!(def.f & FlagsForced) || isAdultDisabled;

			let pref: LabelPreference;
			if (isSystem) {
				pref = def.d;
			} else if (isAdultDisabled) {
				pref = PreferenceHide;
			} else {
				pref = service?.prefs[val] ?? globalPrefs[val] ?? def.d;
			}

			if (pref !== PreferenceHide && pref !== PreferenceWarn) {
				continue;
			}

			let prio: LabelModerationCause['p'];
			if (isForced) {
				prio = 1;
			} else if (pref === PreferenceHide) {
				prio = 2;
			} else if (def.b === BlurContent) {
				prio = def.f & FlagsAdultOnly ? 5 : 7;
			} else if (def.b === BlurMedia) {
				prio = 7;
			} else {
				if (def.s === SeverityNone) {
					continue;
				}

				prio = 8;
			}

			accu.push({
				t: CauseLabel,
				p: prio,

				k: target,

				s: service,
				g: isGlobalDef,
				l: label,
				d: def,
				v: pref,
				n: isForced,
				m: userDid === opts.uid,
			});
		}
	}
};

/** Labels found on a profile, some are about the profile itself and others about the whole account. */
export const decideProfileLabelModeration = (
	accu: ModerationCause[],
	labels: Label[] | undefined,
	userDid: Did,
	opts: ModerationOptions,
) => {
	if (labels) {
		const isProfileLabel = (label: Label) => label.uri.endsWith('/app.bsky.actor.profile/self');

		decideLabelModeration(accu, TargetProfile, labels.filter(isProfileLabel), userDid, opts);
		decideLabelModeration(
			accu,
			TargetAccount,
			labels.filter((label) => !isProfileLabel(label)),
			userDid,
			opts,
		);
	}
};

export const decideMutedPermanentModeration = (accu: ModerationCause[], muted: boolean | undefined) => {
	if (muted) {
		accu.push({ t: CauseMutedPermanent, p: 6 });
	}
};

export const decideMutedTemporaryModeration = (
	accu: ModerationCause[],
	userDid: Did,
	opts: ModerationOptions,
) => {
	const duration = isProfileTempMuted(opts, userDid);

	if (duration != null) {
		accu.push({ t: CauseMutedTemporary, p: 6, d: duration });
	}
};

const shouldAllowKeywordFilter = (filterPref: KeywordPreference, pref: KeywordPreference) => {
	if (pref === PreferenceWarn) {
		return filterPref === pref || filterPref === PreferenceHide;
	}

	if (pref === PreferenceHide) {
		return filterPref === pref;
	}

	return false;
};

export const decideMutedKeywordModeration = (
	accu: ModerationCause[],
	text: string,
	following: boolean,
	pref: KeywordPreference,
	opts: ModerationOptions,
) => {
	const filters = opts.keywords;

	let cache = opts._filtersCache;
	let init = true;

	for (let idx = 0, len = filters.length; idx < len; idx++) {
		const filter = filters[idx];

		if (!shouldAllowKeywordFilter(filter.pref, pref) || (following && filter.noFollows)) {
			continue;
		}

		if (init) {
			if (cache) {
				cache.length = len;
			} else {
				cache = opts._filtersCache = new Array(len);
			}

			init = !init;
		}

		let match = filter.match;

		let matcher: RegExp;
		let cachedMatcher = cache![idx];

		if (!cachedMatcher || cachedMatcher[0] !== match) {
			cache![idx] = [match, (matcher = new RegExp(match, 'i'))];
		} else {
			matcher = cachedMatcher[1];
		}

		if (matcher.test(text)) {
			accu.push({ t: CauseMutedKeyword, p: 6, n: filter.name, v: pref });
		}
	}

	return accu;
};

export interface ModerationUI {
	/** Whether it's overridable */
	o: boolean;

	/** Filters */
	f: ModerationCause[];
	/** Blurs */
	b: ModerationCause[];
	/** Alerts */
	a: ModerationCause[];
	/** Informs */
	i: ModerationCause[];
}

export const getModerationUI = (causes: ModerationCause[], context: ModerationContext): ModerationUI => {
	const filters: ModerationCause[] = [];
	const blurs: ModerationCause[] = [];
	const alerts: ModerationCause[] = [];
	const informs: ModerationCause[] = [];

	let overridable = true;

	for (let i = 0, il = causes.length; i < il; i++) {
		const cause = causes[i];
		const type = cause.t;

		if (type === CauseLabel) {
			const target = cause.k;
			const def = cause.d;

			const flags = def.f;
			const blur = def.b;
			const severity = def.s;

			const behavior = LABEL_BEHAVIORAL_MAPPING[blur][target][context];

			if (cause.v === PreferenceHide && !cause.m) {
				if (
					(context === ContextProfileList && target === TargetAccount) ||
					(context === ContextContentList && (target === TargetContent || target === TargetAccount))
				) {
					filters.push(cause);
				}
			}

			if (behavior === BehaviorBlur || (behavior === BehaviorBlurIfAdultOrAlert && flags & FlagsAdultOnly)) {
				blurs.push(cause);

				if (cause.n && !cause.m) {
					overridable = false;
				}
			} else if (behavior === BehaviorAlertOrInform || behavior === BehaviorBlurIfAdultOrAlert) {
				if (severity === SeverityAlert) {
					alerts.push(cause);
				} else if (severity === SeverityInform) {
					informs.push(cause);
				}
			}
		} else if (type === CauseMutedKeyword) {
			if (context === ContextContentList) {
				if (cause.v === PreferenceHide) {
					filters.push(cause);
				}

				blurs.push(cause);
			}
		} else if (type === CauseMutedTemporary || type === CauseMutedPermanent) {
			if (context === ContextContentList) {
				filters.push(cause);
			}

			if (context !== ContextContentMedia && context !== ContextProfileMedia) {
				blurs.push(cause);
			}
		}
	}

	return {
		o: overridable,
		f: filters.sort(sortByPriority),
		b: blurs.sort(sortByPriority),
		a: alerts,
		i: informs,
	};
};

const sortByPriority = (a: ModerationCause, b: ModerationCause) => {
	return a.p - b.p;
};

export const isProfileTempMuted = (prefs: DeviceModerationOptions, actor: Did): number | null => {
	const date = prefs.tempMutes[actor];
	return date !== undefined && Date.now() < date ? date : null;
};
