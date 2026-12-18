import { createContext, useContext } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import type { MutedWord } from '~/api/preferences';

// Root
export const VIEW_ABOUT = 0;
export const VIEW_ACCOUNTS = 1;
export const VIEW_INTERFACE = 2;
export const VIEW_CONTENT = 3;
export const VIEW_MODERATION = 4;
export const VIEW_IMPORT_EXPORT_SETTINGS = 18;
export const VIEW_KEYWORD_FILTERS = 5;

// Account configuration
export const VIEW_ACCOUNT_CONFIG = 7;
// export const VIEW_ACCOUNT_BLOCKS = 8;
// export const VIEW_ACCOUNT_MUTES = 9;
// export const VIEW_ACCOUNT_MODERATION_LISTS = 10;

// Keyword filters
export const VIEW_KEYWORD_FILTER_FORM = 11;

// Content filters
export const VIEW_HIDDEN_REPOSTERS = 12;
export const VIEW_LABELER_CONFIG = 13;
export const VIEW_LABELER_POPULAR = 14;
export const VIEW_TEMPORARY_MUTES = 15;

// Languages
export const VIEW_ADDITIONAL_LANGUAGE = 16;
export const VIEW_EXCLUDED_TRANSLATION = 17;

// Import/export
export const VIEW_IMPORT_SETTINGS = 19;

// Hashtag groups
export const VIEW_TAG_GROUPS = 20;
export const VIEW_TAG_GROUP_FORM = 21;

// Muted words
export const VIEW_MUTED_WORDS = 22;
export const VIEW_MUTED_WORD_FORM = 23;

// Activity subscriptions
export const VIEW_ACTIVITY_SUBSCRIPTIONS = 24;

export type ViewType =
	| typeof VIEW_ABOUT
	// | typeof VIEW_ACCOUNT_BLOCKS
	| typeof VIEW_ACCOUNT_CONFIG
	// | typeof VIEW_ACCOUNT_MODERATION_LISTS
	// | typeof VIEW_ACCOUNT_MUTES
	| typeof VIEW_ACCOUNTS
	| typeof VIEW_ACTIVITY_SUBSCRIPTIONS
	| typeof VIEW_ADDITIONAL_LANGUAGE
	| typeof VIEW_CONTENT
	| typeof VIEW_EXCLUDED_TRANSLATION
	| typeof VIEW_HIDDEN_REPOSTERS
	| typeof VIEW_INTERFACE
	| typeof VIEW_KEYWORD_FILTER_FORM
	| typeof VIEW_KEYWORD_FILTERS
	| typeof VIEW_LABELER_CONFIG
	| typeof VIEW_LABELER_POPULAR
	| typeof VIEW_MODERATION
	| typeof VIEW_MUTED_WORD_FORM
	| typeof VIEW_MUTED_WORDS
	| typeof VIEW_IMPORT_EXPORT_SETTINGS
	| typeof VIEW_IMPORT_SETTINGS
	| typeof VIEW_TAG_GROUP_FORM
	| typeof VIEW_TAG_GROUPS
	| typeof VIEW_TEMPORARY_MUTES;

export type View =
	// Root
	| { type: typeof VIEW_ABOUT }
	| { type: typeof VIEW_ACCOUNTS }
	| { type: typeof VIEW_INTERFACE }
	| { type: typeof VIEW_CONTENT }
	| { type: typeof VIEW_MODERATION }
	| { type: typeof VIEW_IMPORT_EXPORT_SETTINGS }
	| { type: typeof VIEW_IMPORT_SETTINGS }
	| { type: typeof VIEW_KEYWORD_FILTERS }
	// Account moderation
	// | { type: typeof VIEW_ACCOUNT_BLOCKS; did: Did }
	// | { type: typeof VIEW_ACCOUNT_MODERATION_LISTS; did: Did }
	| { type: typeof VIEW_ACCOUNT_CONFIG; did: Did }
	// | { type: typeof VIEW_ACCOUNT_MUTES; did: Did }
	// Activity subscriptions
	| { type: typeof VIEW_ACTIVITY_SUBSCRIPTIONS; uid: Did }
	// Content filters
	| { type: typeof VIEW_HIDDEN_REPOSTERS }
	| { type: typeof VIEW_LABELER_CONFIG; uid: Did; did: Did }
	| { type: typeof VIEW_LABELER_POPULAR; uid: Did }
	| { type: typeof VIEW_TEMPORARY_MUTES }
	// Keyword filter form
	| { type: typeof VIEW_KEYWORD_FILTER_FORM; id: string | undefined }
	// Muted words
	| { type: typeof VIEW_MUTED_WORDS; uid: Did }
	| { type: typeof VIEW_MUTED_WORD_FORM; uid: Did; word: MutedWord | undefined }
	// Hashtag groups
	| { type: typeof VIEW_TAG_GROUPS }
	| { type: typeof VIEW_TAG_GROUP_FORM; name: string | undefined }
	// Language
	| { type: typeof VIEW_ADDITIONAL_LANGUAGE }
	| { type: typeof VIEW_EXCLUDED_TRANSLATION };

export type ViewParams<T extends ViewType, V = View> = V extends { type: T } ? Omit<V, 'type'> : never;

export interface RouterState {
	readonly current: View;
	readonly canGoBack: boolean;
	back(): void;
	to(next: View): void;
	replace(next: View): void;
}

export const RouterContext = createContext<RouterState>();

export const useViewRouter = () => {
	return useContext(RouterContext)!;
};
