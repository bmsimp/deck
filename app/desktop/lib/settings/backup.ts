import * as v from '@badrap/valita';
import emojiRegex from 'emoji-regex-xs';

import type { ActorIdentifier, Did } from '@atcute/lexicons';
import { isActorIdentifier } from '@atcute/lexicons/syntax';

import {
	type KeywordFilter,
	type KeywordFilterMatcher,
	type KeywordPreference,
	PreferenceHide,
	PreferenceIgnore,
	PreferenceWarn,
} from '~/api/moderation';
import { POST_TYPES } from '~/api/post-types';
import {
	FILTER_CONTACT_MATCHES,
	FILTER_FOLLOWS,
	FILTER_LIKES,
	FILTER_LIKES_VIA_REPOSTS,
	FILTER_MENTIONS,
	FILTER_QUOTES,
	FILTER_REPLIES,
	FILTER_REPOSTS,
	FILTER_REPOSTS_VIA_REPOSTS,
	FILTER_STARTERPACK_JOINS,
	FILTER_SUBSCRIBED_POSTS,
	FILTER_UNVERIFIED,
	FILTER_VERIFIED,
} from '~/api/queries/get-notifications';
import { getActiveSearchFilters } from '~/api/search-filters';

import {
	type DeckConfig,
	PANE_TYPE_BOOKMARKS,
	PANE_TYPE_FEED,
	PANE_TYPE_HOME,
	PANE_TYPE_LIST,
	PANE_TYPE_NOTIFICATIONS,
	PANE_TYPE_PROFILE,
	PANE_TYPE_SEARCH,
	PANE_TYPE_STARTER_PACK_SEARCH,
	PANE_TYPE_THREAD,
	PANE_TYPE_TRENDS,
	PANE_TYPE_USER_SEARCH,
	type PaneConfig,
	PaneSize,
	type PostTypePaneConfig,
	ProfilePaneTab,
	SpecificPaneSize,
} from '~/desktop/globals/panes';
import type { PreferencesSchema } from '~/desktop/globals/settings';

import { mapDefined } from '~/utils/misc';

import { createRegexMatcher } from '~/desktop/components/settings/settings-views/keyword-filters/KeywordFilterFormView';

import { type ColumnOverrides, DENSITIES, FONT_SIZES } from '../column-overrides';
import { ACCENTS, DARK_THEMES, DEFAULT_LOOK, LOOKS } from '../theme';

import { MAX_POST_TAGS, isValidTag } from './tag-groups';

const ATURI_RE =
	/^at:\/\/(did:[a-zA-Z0-9._:%-]+|[a-zA-Z0-9-.]+)\/([a-zA-Z0-9-.]+)\/((?!\.{1,2}$)[a-zA-Z0-9_~.:-]{1,512})(?:#(\/[a-zA-Z0-9._~:@!$&%')(*+,;=\-[\]/\\]*))?$/;
const DID_RE = /^did:[a-z]+:[a-zA-Z0-9._:%-]*[a-zA-Z0-9._-]$/;
const HANDLE_RE = /^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*(?:\.[a-zA-Z]{2,})$/;
const RECORD_KEY_RE = /^(?!\.{1,2}$)[a-zA-Z0-9_~.:-]{1,512}$/;
const TID_RE = /^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/;

const DECK_EMOJI_RE = new RegExp(`^(?:${emojiRegex().source})$`, 'u');

const atUriString = v.string().assert((str) => ATURI_RE.test(str), `expected at-uri`);
const didString = v.string().assert((str): str is Did => DID_RE.test(str), `expected did`);
const handleString = v.string().assert((str) => HANDLE_RE.test(str), `expected handle`);
const recordKeyString = v.string().assert((str) => RECORD_KEY_RE.test(str), `expected record key`);
const tidString = v.string().assert((str) => TID_RE.test(str), `expected tid`);

const isDay = (str: string): boolean => {
	const date = new Date(str);
	return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === str;
};

const integer = v.number().assert((num) => Number.isSafeInteger(num) && num >= 0, `expected integer`);

/** Missing from backups made before they existed, and while a setting follows the app */
const columnOverrides = () => ({
	fontSize: v.union(...FONT_SIZES.map((size) => v.literal(size))).optional(),
	density: v.union(...DENSITIES.map((density) => v.literal(density))).optional(),
});

/** Kept only when set, so columns that follow the app back up as they did before */
const copyColumnOverrides = (pane: ColumnOverrides): ColumnOverrides => {
	return {
		...(pane.fontSize ? { fontSize: pane.fontSize } : {}),
		...(pane.density ? { density: pane.density } : {}),
	};
};

const basePane = v.object({
	id: tidString,
	uid: didString,
	title: v.union(v.null(), v.string()),
	size: v.union(v.null(), v.literal('sm'), v.literal('md'), v.literal('lg')),
	...columnOverrides(),
});

type BasePane = v.Infer<typeof basePane>;

/** Missing from backups made before columns had them, and while they're off */
const gridView = {
	grid: v.boolean().optional(),
};
const postTypeView = {
	...gridView,
	postTypes: v.array(v.union(...POST_TYPES.map((type) => v.literal(type)))).optional(),
};

/** Kept only when they're on, so columns without them back up as they did before */
const copyColumnView = (pane: PostTypePaneConfig): PostTypePaneConfig => {
	return {
		...(pane.postTypes?.length ? { postTypes: [...pane.postTypes] } : {}),
		...(pane.grid ? { grid: true } : {}),
	};
};

const homePane = basePane.extend({
	type: v.literal('home'),
	showQuotes: v.boolean(),
	showReplies: v.union(v.boolean(), v.literal('follows')),
	showReposts: v.boolean(),
	...postTypeView,
});

const notificationPane = basePane.extend({
	type: v.literal('notifications'),
	exclusions: v
		.array(
			v.union(
				v.literal('follows'),
				v.literal('likes'),
				v.literal('mentions'),
				v.literal('quotes'),
				v.literal('replies'),
				v.literal('reposts'),
				v.literal('starterpack-joins'),
				v.literal('verified'),
				v.literal('unverified'),
				v.literal('likes-via-reposts'),
				v.literal('reposts-via-reposts'),
				v.literal('subscribed-posts'),
				v.literal('contact-matches'),
			),
		)
		.chain((arr) => {
			for (let i = 0, len = arr.length; i < len; i++) {
				const val = arr[i];

				for (let j = 0; j < i; j++) {
					if (val === arr[j]) {
						return v.err({
							message: `duplicate "${val}" exclusion`,
							path: [i],
						});
					}
				}
			}

			return v.ok(arr);
		}),
});

type NotificationPane = v.Infer<typeof notificationPane>;

const profilePane = basePane.extend({
	type: v.literal('profile'),
	profile: v.object({
		did: didString,
		handle: handleString,
	}),
	tabs: v.object({
		visible: v.boolean(),
		cursor: v.union(
			v.literal('posts'),
			v.literal('posts_with_replies'),
			v.literal('media'),
			v.literal('likes'),
		),
	}),
});

type ProfilePane = v.Infer<typeof profilePane>;

const feedPane = basePane.extend({
	type: v.literal('feed'),
	feed: v.object({
		uri: atUriString.assert((str) => str.includes('/app.bsky.feed.generator/'), `expected feed uri`),
		name: v.string(),
	}),
	showQuotes: v.boolean(),
	showReplies: v.union(v.boolean(), v.literal('follows')),
	showReposts: v.boolean(),
	infoVisible: v.boolean(),
	...postTypeView,
});

const listPane = basePane.extend({
	type: v.literal('list'),
	list: v.object({
		uri: atUriString.assert((str) => str.includes('/app.bsky.graph.list/'), `expected list uri`),
		name: v.string(),
	}),
	showQuotes: v.boolean(),
	showReplies: v.union(v.boolean(), v.literal('follows')),
	infoVisible: v.boolean(),
	...postTypeView,
});

const actorString = v
	.string()
	.assert((str): str is ActorIdentifier => isActorIdentifier(str), `expected handle or did`);
const dayString = v.string().assert(isDay, `expected date`);

const searchPane = basePane.extend({
	type: v.literal('search'),
	query: v.string(),
	sort: v.union(v.literal('top'), v.literal('latest')),
	/** Missing from backups made before post searches had filters */
	filters: v
		.object({
			authors: v.array(actorString).optional(),
			mentions: v.array(actorString).optional(),
			domains: v.array(v.string()).optional(),
			since: dayString.optional(),
			until: dayString.optional(),
			languages: v.array(v.string()).optional(),
			hasMedia: v.boolean().optional(),
			hasVideo: v.boolean().optional(),
			following: v.boolean().optional(),
		})
		.optional(),
	...gridView,
});

const threadPane = basePane.extend({
	type: v.literal('thread'),
	thread: v.object({
		actor: didString,
		rkey: recordKeyString,
	}),
});

const bookmarksPane = basePane.extend({
	type: v.literal('bookmarks'),
	...gridView,
});

const userSearchPane = basePane.extend({
	type: v.literal('user-search'),
	query: v.string(),
});

const trendsPane = basePane.extend({
	type: v.literal('trends'),
});

const starterPackSearchPane = basePane.extend({
	type: v.literal('starter-pack-search'),
	query: v.string(),
});

const pane = v.union(
	homePane,
	notificationPane,
	profilePane,
	feedPane,
	listPane,
	searchPane,
	threadPane,
	bookmarksPane,
	userSearchPane,
	trendsPane,
	starterPackSearchPane,
);

type Pane = v.Infer<typeof pane>;

const deck = v.object({
	id: tidString,
	name: v.string(),
	emoji: v.string().assert((str) => DECK_EMOJI_RE.test(str)),
	panes: v.array(pane),
});

type Deck = v.Infer<typeof deck>;

const keywordFilterPref = v.union(v.literal('ignore'), v.literal('warn'), v.literal('hide'));

type KeywordFilterPref = v.Infer<typeof keywordFilterPref>;

const wordFilter = v.object({
	id: tidString,
	name: v.string(),
	pref: keywordFilterPref,

	expires: v.union(v.null(), integer),
	matchers: v.array(v.object({ keyword: v.string(), whole: v.boolean() })),
	noFollows: v.boolean(),
});

type WordFilter = v.Infer<typeof wordFilter>;

const repostFilter = v.object({
	did: didString,
});

const tempMuteFilter = v.object({
	did: didString,
	expires: integer,
});

const tagGroup = v.object({
	name: v.string().assert((str) => str.trim().length > 0, `expected name`),
	tags: v
		.array(v.string().assert(isValidTag, `expected valid tag`))
		.assert((arr) => arr.length >= 1 && arr.length <= MAX_POST_TAGS, `expected 1 to ${MAX_POST_TAGS} tags`),
});

export const backupSchema = v.object({
	$version: v.literal(1),
	decks: v.array(deck).chain((arr) => {
		const paneIds = new Set<string>();

		for (let i = 0, len = arr.length; i < len; i++) {
			const deck = arr[i];

			const deckId = deck.id;
			for (let j = 0; j < i; j++) {
				if (deckId === arr[j].id) {
					return v.err({
						message: `duplicate deck id "${deckId}"`,
						path: [i, 'id'],
					});
				}
			}

			const panes = deck.panes;
			for (let j = 0, jlen = panes.length; j < jlen; j++) {
				const pane = panes[j];

				const paneId = pane.id;
				if (paneIds.has(paneId)) {
					return v.err({
						message: `duplicate pane id "${paneId}"`,
						path: [i, 'panes', j, 'id'],
					});
				}

				paneIds.add(paneId);
			}
		}

		return v.ok(arr);
	}),
	ui: v.object({
		theme: v.union(v.literal('auto'), v.literal('dark'), v.literal('light')),
		/** Missing from backups made before Golden hour, and if it was never chosen */
		look: v.union(...LOOKS.map((look) => v.literal(look))).optional(),
		/** Missing from backups made before the dark theme and accent settings existed */
		darkTheme: v.union(...DARK_THEMES.map((theme) => v.literal(theme))).optional(),
		accent: v.union(...ACCENTS.map((accent) => v.literal(accent))).optional(),
		/** Missing from backups made before the font size and density settings existed */
		...columnOverrides(),
		defaultPaneSize: v.union(v.literal('sm'), v.literal('md'), v.literal('lg')),
		profileMediaGrid: v.boolean(),
		threadedReplies: v.boolean(),
		defaultReplyGate: v.union(v.literal('everyone'), v.literal('mentioned'), v.literal('followed')),
		/** Same as `moderation.global` */
		hideVerificationBadges: v.unknown().optional(),
		gifRating: v.union(v.literal('g'), v.literal('pg'), v.literal('pg-13'), v.literal('r')).optional(),
		videoPlayback: v.union(v.literal('viewer'), v.literal('post')).optional(),
	}),
	a11y: v.object({
		warnNoMediaAlt: v.boolean(),
	}),
	/** Missing from backups made before hashtag groups existed */
	composer: v
		.object({
			tagGroups: v.array(tagGroup).chain((arr) => {
				for (let i = 0, len = arr.length; i < len; i++) {
					const name = arr[i].name;

					for (let j = 0; j < i; j++) {
						if (name === arr[j].name) {
							return v.err({
								message: `duplicate hashtag group "${name}"`,
								path: [i, 'name'],
							});
						}
					}
				}

				return v.ok(arr);
			}),
			afterPosting: v.union(v.literal('close'), v.literal('keep-open')).optional(),
		})
		.optional(),
	moderation: v.object({
		/** Only in backups made before these were kept in the account's own preferences */
		global: v.unknown().optional(),
		services: v.unknown().optional(),

		keywords: v.array(wordFilter).chain((arr) => {
			for (let i = 0, len = arr.length; i < len; i++) {
				const filter = arr[i];
				const id = filter.id;

				for (let j = 0; j < i; j++) {
					if (id === arr[j].id) {
						return v.err({
							message: `duplicate keyword filter "${id}"`,
							path: [i, 'id'],
						});
					}
				}
			}

			return v.ok(arr);
		}),

		hideReposts: v.array(repostFilter).chain((arr) => {
			for (let i = 0, len = arr.length; i < len; i++) {
				const did = arr[i].did;

				for (let j = 0; j < i; j++) {
					if (did === arr[j].did) {
						return v.err({
							message: `duplicate "${did}" filter`,
							path: [i, 'did'],
						});
					}
				}
			}

			return v.ok(arr);
		}),
		tempMutes: v.array(tempMuteFilter).chain((arr) => {
			for (let i = 0, len = arr.length; i < len; i++) {
				const did = arr[i].did;

				for (let j = 0; j < i; j++) {
					if (did === arr[j].did) {
						return v.err({
							message: `duplicate "${did}" filter`,
							path: [i, 'did'],
						});
					}
				}
			}

			return v.ok(arr);
		}),
	}),
	language: v.object({
		languages: v.array(v.string()),
		useSystemLanguages: v.boolean(),
		defaultPostLanguage: v.string(),
		allowUnspecified: v.boolean(),
	}),
	translation: v.object({
		to: v.string(),
		exclusions: v.array(v.string()),
	}),
});

type Backup = v.Infer<typeof backupSchema>;

const fromBackupPaneSize = (size: Backup['ui']['defaultPaneSize']): PaneSize => {
	switch (size) {
		case 'sm':
			return PaneSize.SMALL;
		case 'md':
			return PaneSize.MEDIUM;
		case 'lg':
			return PaneSize.LARGE;
	}
};

const toBackupPaneSize = (size: PaneSize): Backup['ui']['defaultPaneSize'] => {
	switch (size) {
		case PaneSize.SMALL:
			return 'sm';
		case PaneSize.MEDIUM:
			return 'md';
		case PaneSize.LARGE:
			return 'lg';
	}
};

const fromBackupReplyGate = (
	gate: Backup['ui']['defaultReplyGate'],
): PreferencesSchema['ui']['defaultReplyGate'] => {
	switch (gate) {
		case 'everyone':
			return 'e';
		case 'followed':
			return 'f';
		case 'mentioned':
			return 'm';
	}
};

const toBackupReplyGate = (
	gate: PreferencesSchema['ui']['defaultReplyGate'],
): Backup['ui']['defaultReplyGate'] => {
	switch (gate) {
		case 'e':
			return 'everyone';
		case 'f':
			return 'followed';
		case 'm':
			return 'mentioned';
	}
};

const fromBackupSpecificPaneSize = (size: BasePane['size']): SpecificPaneSize => {
	switch (size) {
		case null:
			return SpecificPaneSize.INHERIT;
		case 'sm':
			return SpecificPaneSize.SMALL;
		case 'md':
			return SpecificPaneSize.MEDIUM;
		case 'lg':
			return SpecificPaneSize.LARGE;
	}
};

const toBackupSpecificPaneSize = (size: SpecificPaneSize): BasePane['size'] => {
	switch (size) {
		case SpecificPaneSize.INHERIT:
			return null;
		case SpecificPaneSize.SMALL:
			return 'sm';
		case SpecificPaneSize.MEDIUM:
			return 'md';
		case SpecificPaneSize.LARGE:
			return 'lg';
	}
};

const fromBackupProfileTab = (tab: ProfilePane['tabs']['cursor']): ProfilePaneTab => {
	switch (tab) {
		case 'likes':
			return ProfilePaneTab.LIKES;
		case 'media':
			return ProfilePaneTab.MEDIA;
		case 'posts':
			return ProfilePaneTab.POSTS;
		case 'posts_with_replies':
			return ProfilePaneTab.POSTS_WITH_REPLIES;
	}
};

const toBackupProfileTab = (tab: ProfilePaneTab): ProfilePane['tabs']['cursor'] => {
	switch (tab) {
		case ProfilePaneTab.LIKES:
			return 'likes';
		case ProfilePaneTab.MEDIA:
			return 'media';
		case ProfilePaneTab.POSTS:
			return 'posts';
		case ProfilePaneTab.POSTS_WITH_REPLIES:
			return 'posts_with_replies';
	}
};

const fromBackupPane = (pane: Pane): PaneConfig => {
	switch (pane.type) {
		case 'home': {
			return {
				type: PANE_TYPE_HOME,

				id: pane.id,
				title: pane.title,
				size: fromBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				showReplies: pane.showReplies,
				showReposts: pane.showReposts,
				showQuotes: pane.showQuotes,
				...copyColumnView(pane),
			};
		}
		case 'notifications': {
			const exclusions = new Set(pane.exclusions);

			let mask = 0;
			if (exclusions.has('follows')) {
				mask |= FILTER_FOLLOWS;
			}
			if (exclusions.has('likes')) {
				mask |= FILTER_LIKES;
			}
			if (exclusions.has('mentions')) {
				mask |= FILTER_MENTIONS;
			}
			if (exclusions.has('quotes')) {
				mask |= FILTER_QUOTES;
			}
			if (exclusions.has('replies')) {
				mask |= FILTER_REPLIES;
			}
			if (exclusions.has('reposts')) {
				mask |= FILTER_REPOSTS;
			}
			if (exclusions.has('starterpack-joins')) {
				mask |= FILTER_STARTERPACK_JOINS;
			}
			if (exclusions.has('verified')) {
				mask |= FILTER_VERIFIED;
			}
			if (exclusions.has('unverified')) {
				mask |= FILTER_UNVERIFIED;
			}
			if (exclusions.has('likes-via-reposts')) {
				mask |= FILTER_LIKES_VIA_REPOSTS;
			}
			if (exclusions.has('reposts-via-reposts')) {
				mask |= FILTER_REPOSTS_VIA_REPOSTS;
			}
			if (exclusions.has('subscribed-posts')) {
				mask |= FILTER_SUBSCRIBED_POSTS;
			}
			if (exclusions.has('contact-matches')) {
				mask |= FILTER_CONTACT_MATCHES;
			}

			return {
				type: PANE_TYPE_NOTIFICATIONS,

				id: pane.id,
				title: pane.title,
				size: fromBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				mask: mask,
			};
		}
		case 'profile': {
			return {
				type: PANE_TYPE_PROFILE,

				id: pane.id,
				title: pane.title,
				size: fromBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				profile: {
					did: pane.profile.did,
					handle: pane.profile.handle,
				},
				tab: fromBackupProfileTab(pane.tabs.cursor),
				tabVisible: pane.tabs.visible,
			};
		}
		case 'feed': {
			return {
				type: PANE_TYPE_FEED,

				id: pane.id,
				title: pane.title,
				size: fromBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				feed: {
					uri: pane.feed.uri,
					name: pane.feed.name,
				},
				showReplies: pane.showReplies,
				showReposts: pane.showReposts,
				showQuotes: pane.showQuotes,
				infoVisible: pane.infoVisible,
				...copyColumnView(pane),
			};
		}
		case 'list': {
			return {
				type: PANE_TYPE_LIST,

				id: pane.id,
				title: pane.title,
				size: fromBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				list: {
					uri: pane.list.uri,
					name: pane.list.name,
				},
				showReplies: pane.showReplies,
				showQuotes: pane.showQuotes,
				infoVisible: pane.infoVisible,
				...copyColumnView(pane),
			};
		}
		case 'search': {
			return {
				type: PANE_TYPE_SEARCH,

				id: pane.id,
				title: pane.title,
				size: fromBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				query: pane.query,
				sort: pane.sort,
				filters: getActiveSearchFilters(pane.filters),
				...copyColumnView(pane),
			};
		}
		case 'thread': {
			return {
				type: PANE_TYPE_THREAD,

				id: pane.id,
				title: pane.title,
				size: fromBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				thread: {
					actor: pane.thread.actor,
					rkey: pane.thread.rkey,
				},
			};
		}
		case 'bookmarks': {
			return {
				type: PANE_TYPE_BOOKMARKS,

				id: pane.id,
				title: pane.title,
				size: fromBackupSpecificPaneSize(pane.size),
				uid: pane.uid,
				...copyColumnView(pane),
			};
		}
		case 'user-search': {
			return {
				type: PANE_TYPE_USER_SEARCH,

				id: pane.id,
				title: pane.title,
				size: fromBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				query: pane.query,
			};
		}
		case 'trends': {
			return {
				type: PANE_TYPE_TRENDS,

				id: pane.id,
				title: pane.title,
				size: fromBackupSpecificPaneSize(pane.size),
				uid: pane.uid,
			};
		}
		case 'starter-pack-search': {
			return {
				type: PANE_TYPE_STARTER_PACK_SEARCH,

				id: pane.id,
				title: pane.title,
				size: fromBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				query: pane.query,
			};
		}
	}
};

const toBackupPane = (pane: PaneConfig): Pane => {
	switch (pane.type) {
		case PANE_TYPE_HOME: {
			return {
				type: 'home',

				id: pane.id,
				title: pane.title,
				size: toBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				showReplies: pane.showReplies,
				showReposts: pane.showReposts,
				showQuotes: pane.showQuotes,
				...copyColumnView(pane),
			};
		}
		case PANE_TYPE_NOTIFICATIONS: {
			const mask = pane.mask;
			const exclusions: NotificationPane['exclusions'] = [];

			if (mask & FILTER_FOLLOWS) {
				exclusions.push('follows');
			}
			if (mask & FILTER_LIKES) {
				exclusions.push('likes');
			}
			if (mask & FILTER_MENTIONS) {
				exclusions.push('mentions');
			}
			if (mask & FILTER_QUOTES) {
				exclusions.push('quotes');
			}
			if (mask & FILTER_REPLIES) {
				exclusions.push('replies');
			}
			if (mask & FILTER_REPOSTS) {
				exclusions.push('reposts');
			}
			if (mask & FILTER_STARTERPACK_JOINS) {
				exclusions.push('starterpack-joins');
			}
			if (mask & FILTER_VERIFIED) {
				exclusions.push('verified');
			}
			if (mask & FILTER_UNVERIFIED) {
				exclusions.push('unverified');
			}
			if (mask & FILTER_LIKES_VIA_REPOSTS) {
				exclusions.push('likes-via-reposts');
			}
			if (mask & FILTER_REPOSTS_VIA_REPOSTS) {
				exclusions.push('reposts-via-reposts');
			}
			if (mask & FILTER_SUBSCRIBED_POSTS) {
				exclusions.push('subscribed-posts');
			}
			if (mask & FILTER_CONTACT_MATCHES) {
				exclusions.push('contact-matches');
			}

			return {
				type: PANE_TYPE_NOTIFICATIONS,

				id: pane.id,
				title: pane.title,
				size: toBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				exclusions: exclusions,
			};
		}
		case PANE_TYPE_PROFILE: {
			return {
				type: 'profile',

				id: pane.id,
				title: pane.title,
				size: toBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				profile: {
					did: pane.profile.did,
					handle: pane.profile.handle,
				},
				tabs: {
					visible: pane.tabVisible,
					cursor: toBackupProfileTab(pane.tab),
				},
			};
		}
		case PANE_TYPE_FEED: {
			return {
				type: PANE_TYPE_FEED,

				id: pane.id,
				title: pane.title,
				size: toBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				feed: {
					uri: pane.feed.uri,
					name: pane.feed.name,
				},
				showReplies: pane.showReplies,
				showReposts: pane.showReposts,
				showQuotes: pane.showQuotes,
				infoVisible: pane.infoVisible,
				...copyColumnView(pane),
			};
		}
		case PANE_TYPE_LIST: {
			return {
				type: PANE_TYPE_LIST,

				id: pane.id,
				title: pane.title,
				size: toBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				list: {
					uri: pane.list.uri,
					name: pane.list.name,
				},
				showReplies: pane.showReplies,
				showQuotes: pane.showQuotes,
				infoVisible: pane.infoVisible,
				...copyColumnView(pane),
			};
		}
		case PANE_TYPE_SEARCH: {
			return {
				type: 'search',

				id: pane.id,
				title: pane.title,
				size: toBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				query: pane.query,
				sort: pane.sort,
				filters: getActiveSearchFilters(pane.filters),
				...copyColumnView(pane),
			};
		}
		case PANE_TYPE_THREAD: {
			return {
				type: 'thread',

				id: pane.id,
				title: pane.title,
				size: toBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				thread: {
					actor: pane.thread.actor,
					rkey: pane.thread.rkey,
				},
			};
		}
		case PANE_TYPE_BOOKMARKS: {
			return {
				type: 'bookmarks',

				id: pane.id,
				title: pane.title,
				size: toBackupSpecificPaneSize(pane.size),
				uid: pane.uid,
				...copyColumnView(pane),
			};
		}
		case PANE_TYPE_USER_SEARCH: {
			return {
				type: 'user-search',

				id: pane.id,
				title: pane.title,
				size: toBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				query: pane.query,
			};
		}
		case PANE_TYPE_TRENDS: {
			return {
				type: 'trends',

				id: pane.id,
				title: pane.title,
				size: toBackupSpecificPaneSize(pane.size),
				uid: pane.uid,
			};
		}
		case PANE_TYPE_STARTER_PACK_SEARCH: {
			return {
				type: 'starter-pack-search',

				id: pane.id,
				title: pane.title,
				size: toBackupSpecificPaneSize(pane.size),
				uid: pane.uid,

				query: pane.query,
			};
		}
	}
};

const fromBackupDeck = (deck: Deck): DeckConfig => {
	return {
		id: deck.id,
		name: deck.name,
		emoji: deck.emoji,
		panes: deck.panes.map((pane) => ({ ...fromBackupPane(pane), ...copyColumnOverrides(pane) })),
	};
};

const toBackupDeck = (deck: DeckConfig): Deck => {
	return {
		id: deck.id,
		name: deck.name,
		emoji: deck.emoji,
		panes: deck.panes.map((pane) => ({ ...toBackupPane(pane), ...copyColumnOverrides(pane) })),
	};
};

const fromBackupKeywordPref = (pref: KeywordFilterPref): KeywordPreference => {
	switch (pref) {
		case 'ignore': {
			return PreferenceIgnore;
		}
		case 'warn': {
			return PreferenceWarn;
		}
		case 'hide': {
			return PreferenceHide;
		}
	}
};

const toBackupKeywordPref = (pref: KeywordPreference): KeywordFilterPref => {
	switch (pref) {
		case PreferenceIgnore: {
			return 'ignore';
		}
		case PreferenceWarn: {
			return 'warn';
		}
		case PreferenceHide: {
			return 'hide';
		}
	}
};

const fromBackupWordFilter = (filter: WordFilter): KeywordFilter => {
	const matchers = filter.matchers.map((match): KeywordFilterMatcher => [match.keyword, match.whole]);

	return {
		id: filter.id,
		name: filter.name,

		pref: fromBackupKeywordPref(filter.pref),
		expires: filter.expires ?? undefined,

		noFollows: filter.noFollows,
		matchers: matchers,

		match: createRegexMatcher(matchers),
	};
};

const toBackupWordFilter = (filter: KeywordFilter): WordFilter => {
	return {
		id: filter.id,
		name: filter.name,

		pref: toBackupKeywordPref(filter.pref),
		expires: filter.expires ?? null,

		noFollows: filter.noFollows,
		matchers: filter.matchers.map(([keyword, whole]) => ({ keyword, whole })),
	};
};

/**
 * Whether the backup has labels, labelers or the verification badge setting.
 * Those are in the account's own preferences now, so they don't get imported.
 */
export const hasSkippedSettings = (data: Backup): boolean => {
	return (
		data.moderation.global !== undefined ||
		data.moderation.services !== undefined ||
		data.ui.hideVerificationBadges !== undefined
	);
};

/** Goes along with {@link hasSkippedSettings}. */
export const SKIPPED_SETTINGS_NOTE = `This backup also has content labels, labelers or the verification badge setting. They belong to your Bluesky accounts now, so they will be skipped.`;

/** What isn't in a backup is taken from the `current` preferences. */
export const fromBackup = (
	data: Backup,
	isOnboarding: boolean,
	current: PreferencesSchema,
): PreferencesSchema => {
	return {
		$version: 15,
		onboarding: isOnboarding,
		decks: data.decks.map(fromBackupDeck),
		ui: {
			defaultPaneSize: fromBackupPaneSize(data.ui.defaultPaneSize),
			defaultReplyGate: fromBackupReplyGate(data.ui.defaultReplyGate),
			profileMediaGrid: data.ui.profileMediaGrid,
			theme: data.ui.theme,
			look: data.ui.look ?? DEFAULT_LOOK,
			darkTheme: data.ui.darkTheme ?? 'dim',
			accent: data.ui.accent ?? 'bluesky',
			fontSize: data.ui.fontSize ?? 'default',
			density: data.ui.density ?? 'comfortable',
			threadedReplies: data.ui.threadedReplies,
			hideVerificationBadges: current.ui.hideVerificationBadges,
			gifRating: data.ui.gifRating,
			videoPlayback: data.ui.videoPlayback,
		},
		a11y: {
			warnNoMediaAlt: data.a11y.warnNoMediaAlt,
		},
		composer: {
			tagGroups: data.composer?.tagGroups ?? [],
			afterPosting: data.composer?.afterPosting,
		},
		moderation: {
			// Not used anymore, but an older version of the app still needs them
			updatedAt: current.moderation.updatedAt,
			labels: current.moderation.labels,
			services: current.moderation.services,
			labelerNoticeSeen: current.moderation.labelerNoticeSeen,

			hideReposts: data.moderation.hideReposts.map((filter) => filter.did),
			keywords: data.moderation.keywords.map(fromBackupWordFilter),
			tempMutes: Object.fromEntries(data.moderation.tempMutes.map((filter) => [filter.did, filter.expires])),
		},
		language: {
			allowUnspecified: data.language.allowUnspecified,
			defaultPostLanguage: data.language.defaultPostLanguage,
			languages: data.language.languages,
			useSystemLanguages: data.language.useSystemLanguages,
		},
		translation: {
			exclusions: data.translation.exclusions,
			to: data.translation.to,
		},
	};
};

export const toBackup = (data: PreferencesSchema): Backup => {
	return {
		$version: 1,
		decks: data.decks.map(toBackupDeck),
		ui: {
			defaultPaneSize: toBackupPaneSize(data.ui.defaultPaneSize),
			defaultReplyGate: toBackupReplyGate(data.ui.defaultReplyGate),
			profileMediaGrid: data.ui.profileMediaGrid,
			theme: data.ui.theme,
			look: data.ui.look,
			darkTheme: data.ui.darkTheme,
			accent: data.ui.accent,
			fontSize: data.ui.fontSize,
			density: data.ui.density,
			threadedReplies: data.ui.threadedReplies,
			gifRating: data.ui.gifRating,
			videoPlayback: data.ui.videoPlayback,
		},
		a11y: {
			warnNoMediaAlt: data.a11y.warnNoMediaAlt,
		},
		composer: {
			tagGroups: data.composer.tagGroups,
			afterPosting: data.composer.afterPosting,
		},
		moderation: {
			hideReposts: data.moderation.hideReposts.map((did) => ({ did })),
			keywords: data.moderation.keywords.map(toBackupWordFilter),
			tempMutes: mapDefined(Object.entries(data.moderation.tempMutes), ([did, expires]) => {
				if (expires !== undefined) {
					return { did: did as Did, expires };
				}
			}),
		},
		language: {
			allowUnspecified: data.language.allowUnspecified,
			defaultPostLanguage: data.language.defaultPostLanguage,
			languages: data.language.languages,
			useSystemLanguages: data.language.useSystemLanguages,
		},
		translation: {
			exclusions: data.translation.exclusions,
			to: data.translation.to,
		},
	};
};
