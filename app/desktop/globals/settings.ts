import type { Did } from '@atcute/lexicons';
import * as TID from '@atcute/tid';

import { DEFAULT_MODERATION_LABELER } from '~/api/globals/defaults';
import type { DeviceModerationOptions, LabelPreferenceMapping, ModerationService } from '~/api/moderation';
import type { GifRating } from '~/api/queries/get-gifs';
import type { LanguagePreferences, TranslationPreferences } from '~/api/types';

import { createReactiveLocalStorage } from '~/utils/storage';

import type { VideoPlayback } from '~/com/lib/video-playback';

import type { Density, FontSize } from '../lib/column-overrides';
import type { Accent, ColorMode, DarkTheme, Look } from '../lib/theme';

import { desktopEvents } from './events';
import { type DeckConfig, type NewPane, type PaneConfig, PaneSize, SpecificPaneSize } from './panes';

export interface ModerationPreferences extends DeviceModerationOptions {
	/**
	 * Accounts that were told which of the old shared labelers they lack, see
	 * `services`. Optional so existing preferences need no migration.
	 */
	labelerNoticeSeen?: Did[];

	/** @deprecated Comes from the account now. Kept so that an older version of the app still works. */
	labels: LabelPreferenceMapping;
	/** @deprecated Same as `labels`, and only read to tell accounts which ones they lack. */
	services: ModerationService[];
	/** @deprecated Same as `labels` */
	updatedAt: number;
}

export interface TagGroup {
	/** Unique among the groups */
	name: string;
	tags: string[];
}

/** What the composer does once a post is sent */
export type AfterPosting = 'close' | 'keep-open';

export interface PreferencesSchema {
	$version: 15;
	/** Onboarding mode */
	onboarding: boolean;
	/** Deck configuration */
	decks: DeckConfig[];
	/** UI configuration */
	ui: {
		/** Color mode. Keeps the name `theme` so that an older version of the app still reads it. */
		theme: ColorMode;
		/** Theme, Golden hour if unset; optional so existing preferences need no migration */
		look?: Look;
		/** Dark theme of the Bluesky theme, used whenever the colour mode resolves to dark */
		darkTheme: DarkTheme;
		/** Accent colour of the Bluesky theme */
		accent: Accent;
		/** Font size, Default if unset; optional so existing preferences need no migration */
		fontSize?: FontSize;
		/** Density, Comfortable if unset; optional for the same reason */
		density?: Density;
		/** Default pane size */
		defaultPaneSize: PaneSize;
		/** Show grid UI for profile media */
		profileMediaGrid: boolean;
		/** Show thread replies in a threaded view */
		threadedReplies: boolean;
		/** Who can reply to your posts */
		defaultReplyGate: 'e' | 'm' | 'f';
		/** @deprecated Comes from the account now. Kept so that an older version of the app still works. */
		hideVerificationBadges?: boolean;
		/** Highest rating in GIF search results, PG-13 if unset; optional for the same reason */
		gifRating?: GifRating;
		/** Where a clicked video plays, in the viewer if unset; optional for the same reason */
		videoPlayback?: VideoPlayback;
	};
	/** Accessibility configuration */
	a11y: {
		/** Warn if the media being posted contains no alt text */
		warnNoMediaAlt: boolean;
	};
	/** Composer configuration */
	composer: {
		/** Sets of hidden tags that can be added to a post at once */
		tagGroups: TagGroup[];
		/** What to do once a post is sent, closes if unset; optional so existing preferences need no migration */
		afterPosting?: AfterPosting;
	};
	/** Content moderation */
	moderation: ModerationPreferences;
	/** Language configuration */
	language: LanguagePreferences;
	/** Translation configuration */
	translation: TranslationPreferences;
}

const PREF_KEY = 'rantai_prefs';

export const preferences = createReactiveLocalStorage<PreferencesSchema>(PREF_KEY, (version, prev) => {
	if (version === 0) {
		const object: PreferencesSchema = {
			$version: 15,
			onboarding: true,
			decks: [],
			ui: {
				theme: 'auto',
				darkTheme: 'dim',
				accent: 'bluesky',
				defaultPaneSize: PaneSize.MEDIUM,
				profileMediaGrid: true,
				threadedReplies: false,
				defaultReplyGate: 'e',
			},
			a11y: {
				warnNoMediaAlt: true,
			},
			composer: {
				tagGroups: [],
			},
			moderation: {
				updatedAt: 0,
				labels: {},
				services: [
					{
						did: DEFAULT_MODERATION_LABELER,
						redact: true,
						profile: { handle: 'moderation.bsky.app' },
						prefs: {},
						vals: [],
						defs: {},
					},
				],
				keywords: [],
				hideReposts: [],
				tempMutes: {},
			},
			language: {
				languages: [],
				useSystemLanguages: true,
				allowUnspecified: true,
				defaultPostLanguage: 'system',
			},
			translation: {
				to: 'system',
				exclusions: [],
			},
		};

		return object;
	}

	if (version < 10) {
		const _next = prev as PreferencesSchema;

		delete prev.rev;

		_next.moderation = {
			updatedAt: 0,
			labels: {},
			services: [
				{
					did: DEFAULT_MODERATION_LABELER,
					redact: true,
					profile: { handle: 'moderation.bsky.app' },
					prefs: {},
					vals: [],
					defs: {},
				},
			],
			keywords: prev.moderation.keywords,
			hideReposts: prev.filters.hideReposts,
			tempMutes: prev.filters.tempMutes,
		};
	}

	if (version < 11) {
		const _next = prev as PreferencesSchema;

		_next.ui.defaultReplyGate = 'e';
	}

	if (version < 12) {
		const _next = prev as PreferencesSchema;

		for (const deck of _next.decks) {
			for (const pane of deck.panes) {
				if (pane.type === 'search') {
					pane.sort = 'latest';
				}
			}
		}
	}

	if (version < 13) {
		const _next = prev as PreferencesSchema;

		for (const deck of _next.decks) {
			for (const pane of deck.panes) {
				if (pane.type === 'notifications') {
					pane.mask = 0;
				}
			}
		}
	}

	if (version < 14) {
		const _next = prev as PreferencesSchema;

		_next.composer = { tagGroups: [] };
	}

	if (version < 15) {
		const _next = prev as PreferencesSchema;

		// The colour mode keeps its values: auto is System, light and dark stay.
		_next.ui.darkTheme = 'dim';
		_next.ui.accent = 'bluesky';

		_next.$version = 15;
	}

	return prev;
});

const createPane = <T extends PaneConfig>(partial: NewPane<T> & { uid: Did }): PaneConfig => {
	// @ts-expect-error
	return {
		...partial,
		id: TID.now(),
		size: SpecificPaneSize.INHERIT,
		title: partial.title ?? null,
	};
};

export const addPane = <T extends PaneConfig>(
	deck: DeckConfig,
	partial: NewPane<T> & { uid: Did },
	index?: number,
) => {
	const pane = createPane(partial);

	if (index !== undefined) {
		deck.panes.splice(index, 0, pane);
	} else {
		deck.panes.push(pane);
	}

	desktopEvents.emit(`focuspane:${pane.id}`);
};

/** Adds columns to the end of the deck in this order, and scrolls to the first. */
export const addPanes = (deck: DeckConfig, partials: (NewPane<PaneConfig> & { uid: Did })[]) => {
	const panes = partials.map(createPane);

	if (panes.length === 0) {
		return;
	}

	deck.panes.push(...panes);
	desktopEvents.emit(`focuspane:${panes[0].id}`);
};

export const resolvePaneSize = (size: SpecificPaneSize): PaneSize => {
	if (size === SpecificPaneSize.INHERIT) {
		return preferences.ui.defaultPaneSize;
	}

	return size as any as PaneSize;
};
