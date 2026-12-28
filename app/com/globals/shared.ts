// Holds "common" preferences for components and utilities under ~/com folder.
// This should be set up in the main entrypoints.
// It's rather ugly, but alas.
// Previously this was a context, but after a while it didn't seem to be
// necessary, so now it's been turned into a singleton.
import { type Accessor, createMemo, createRoot, createSignal } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import type { ModerationOptions } from '~/api/moderation';
import type { LanguagePreferences, TranslationPreferences } from '~/api/types';

import { assert } from '~/utils/misc';

import type { VideoPlayback } from '../lib/video-playback';

// Moderation results are cached for performance reasons, and at the moment it's
// done by having an array of cache key that it would dirty-check.

// It's not ideal, but not much that can be done until Solid.js offers
// lazily-computed memoization. (2.0 thing apparently)

// The options differ between accounts, and the same object is returned for an
// account until something about it changes.
let _createModerationOptions: ((uid: Did) => ModerationOptions) | undefined;

const _moderationOptions = new Map<Did, Accessor<ModerationOptions>>();
const [_moderationVersion, _setModerationVersion] = createSignal(0);

const [_languagePreferences, setLanguagePreferences] = createSignal<LanguagePreferences>();
const [_translationPreferences, setTranslationPreferences] = createSignal<TranslationPreferences>();

/** Moderation options for content that was loaded by this account. */
export const getModerationOptions = (uid: Did): ModerationOptions => {
	let options = _moderationOptions.get(uid);

	if (!options) {
		const create = _createModerationOptions;
		assert(create != null);

		options = createRoot(() => {
			return createMemo(() => {
				_moderationVersion();
				return create(uid);
			});
		});

		_moderationOptions.set(uid, options);
	}

	return options();
};

/** Call after changing something in the device settings that the options can't see by themselves. */
export const bustModeration = (): void => {
	_setModerationVersion((version) => version + 1);
};

export const getLanguagePreferences = (): LanguagePreferences => {
	const $languagePreferences = _languagePreferences();
	assert($languagePreferences != null);

	return $languagePreferences;
};

export const getTranslationPreferences = (): TranslationPreferences => {
	const $translationPreferences = _translationPreferences();
	assert($translationPreferences != null);

	return $translationPreferences;
};

let _getVideoPlayback: (() => VideoPlayback | undefined) | undefined;

/** Where the user wants clicked videos to play, `undefined` if they haven't chosen. */
export const getVideoPlayback = (): VideoPlayback | undefined => _getVideoPlayback?.();

/** `fn` is called on every click on a video. */
export const setVideoPlaybackGetter = (fn: () => VideoPlayback | undefined): void => {
	_getVideoPlayback = fn;
};

export const getTimelineQueryMeta = (uid: Did) => {
	return {
		moderation: getModerationOptions(uid),
		language: getLanguagePreferences(),
	};
};

/** `fn` is tracked, and runs again for the accounts in use whenever something it read changes. */
export const setModerationOptionsFactory = (fn: (uid: Did) => ModerationOptions): void => {
	_createModerationOptions = fn;
};

export { setLanguagePreferences, setTranslationPreferences };
