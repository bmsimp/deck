import type { Did } from '@atcute/lexicons';

import { type PostType, resolvePostTypes } from '~/api/post-types';
import type { PostTypeParams } from '~/api/queries/get-timeline';
import type { SearchFilters } from '~/api/search-filters';

import type { ColumnOverrides } from '../lib/column-overrides';

export const PANE_TYPE_HOME = 'home';
export const PANE_TYPE_NOTIFICATIONS = 'notifications';
export const PANE_TYPE_PROFILE = 'profile';
export const PANE_TYPE_FEED = 'feed';
export const PANE_TYPE_LIST = 'list';
export const PANE_TYPE_SEARCH = 'search';
export const PANE_TYPE_THREAD = 'thread';
export const PANE_TYPE_BOOKMARKS = 'bookmarks';
export const PANE_TYPE_USER_SEARCH = 'user-search';
export const PANE_TYPE_TRENDS = 'trends';
export const PANE_TYPE_STARTER_PACK_SEARCH = 'starter-pack-search';

export type PaneType =
	| typeof PANE_TYPE_HOME
	| typeof PANE_TYPE_NOTIFICATIONS
	| typeof PANE_TYPE_PROFILE
	| typeof PANE_TYPE_FEED
	| typeof PANE_TYPE_LIST
	| typeof PANE_TYPE_SEARCH
	| typeof PANE_TYPE_THREAD
	| typeof PANE_TYPE_BOOKMARKS
	| typeof PANE_TYPE_USER_SEARCH
	| typeof PANE_TYPE_TRENDS
	| typeof PANE_TYPE_STARTER_PACK_SEARCH;

export const labelizePaneType = (type: PaneType) => {
	switch (type) {
		case PANE_TYPE_HOME:
			return 'Home';
		case PANE_TYPE_NOTIFICATIONS:
			return 'Notifications';
		case PANE_TYPE_PROFILE:
			return 'Profile';
		case PANE_TYPE_FEED:
			return 'Feed';
		case PANE_TYPE_LIST:
			return 'User List';
		case PANE_TYPE_SEARCH:
			return 'Search';
		case PANE_TYPE_THREAD:
			return 'Thread';
		case PANE_TYPE_BOOKMARKS:
			return 'Bookmarks';
		case PANE_TYPE_USER_SEARCH:
			return 'User search';
		case PANE_TYPE_TRENDS:
			return 'Trending topics';
		case PANE_TYPE_STARTER_PACK_SEARCH:
			return 'Starter pack search';
		default:
			// Saved by a newer version than this one
			return 'Unknown column';
	}
};

export const enum PaneSize {
	SMALL = 'sm',
	MEDIUM = 'md',
	LARGE = 'lg',
}

export const enum SpecificPaneSize {
	INHERIT = 'inherit',
	SMALL = 'sm',
	MEDIUM = 'md',
	LARGE = 'lg',
}

export const enum ProfilePaneTab {
	POSTS = 'posts',
	POSTS_WITH_REPLIES = 'posts_with_replies',
	MEDIA = 'media',
	LIKES = 'likes',
}

export interface BasePaneConfig extends ColumnOverrides {
	readonly type: PaneType;
	readonly id: string;
	title: string | null;
	size: SpecificPaneSize;
	uid: Did;
}

/** Optional so existing columns need no migration: missing means off */
export interface GridPaneConfig {
	/** Shown as a grid view of its photos and videos */
	grid?: boolean;
}

/** Optional so existing columns need no migration: missing means off */
export interface PostTypePaneConfig extends GridPaneConfig {
	/** The post type filter. Empty shows every kind of post. */
	postTypes?: PostType[];
}

export interface HomePaneConfig extends BasePaneConfig, PostTypePaneConfig {
	readonly type: typeof PANE_TYPE_HOME;
	showReplies: 'follows' | boolean;
	showReposts: boolean;
	showQuotes: boolean;
}

export interface NotificationsPaneConfig extends BasePaneConfig {
	readonly type: typeof PANE_TYPE_NOTIFICATIONS;
	mask: number;
}

export interface ProfilePaneConfig extends BasePaneConfig {
	readonly type: typeof PANE_TYPE_PROFILE;
	profile: {
		did: Did;
		handle: string;
		// name?: string;
	};
	tab: ProfilePaneTab;
	tabVisible: boolean;
}

export interface CustomFeedPaneConfig extends BasePaneConfig, PostTypePaneConfig {
	readonly type: typeof PANE_TYPE_FEED;
	feed: {
		uri: string;
		name: string;
	};
	showReplies: 'follows' | boolean;
	showReposts: boolean;
	showQuotes: boolean;
	infoVisible: boolean;
}

export interface CustomListPaneConfig extends BasePaneConfig, PostTypePaneConfig {
	readonly type: typeof PANE_TYPE_LIST;
	list: {
		uri: string;
		name: string;
	};
	showReplies: 'follows' | boolean;
	showQuotes: boolean;
	infoVisible: boolean;
}

export interface SearchPaneConfig extends BasePaneConfig, GridPaneConfig {
	readonly type: typeof PANE_TYPE_SEARCH;
	query: string;
	sort: 'top' | 'latest';
	/** Optional so existing columns need no migration */
	filters?: SearchFilters;
}

export interface ThreadPaneConfig extends BasePaneConfig {
	readonly type: typeof PANE_TYPE_THREAD;
	thread: {
		actor: Did;
		rkey: string;
	};
}

export interface BookmarksPaneConfig extends BasePaneConfig, GridPaneConfig {
	readonly type: typeof PANE_TYPE_BOOKMARKS;
}

export interface UserSearchPaneConfig extends BasePaneConfig {
	readonly type: typeof PANE_TYPE_USER_SEARCH;
	query: string;
}

export interface TrendsPaneConfig extends BasePaneConfig {
	readonly type: typeof PANE_TYPE_TRENDS;
}

export interface StarterPackSearchPaneConfig extends BasePaneConfig {
	readonly type: typeof PANE_TYPE_STARTER_PACK_SEARCH;
	query: string;
}

export type PaneConfig =
	| HomePaneConfig
	| NotificationsPaneConfig
	| ProfilePaneConfig
	| CustomFeedPaneConfig
	| CustomListPaneConfig
	| SearchPaneConfig
	| ThreadPaneConfig
	| BookmarksPaneConfig
	| UserSearchPaneConfig
	| TrendsPaneConfig
	| StarterPackSearchPaneConfig;

/** What has to be given to add a column, besides the account it's for */
export type NewPane<T extends PaneConfig> = Omit<T, 'id' | 'size' | 'title' | 'uid'> & {
	/** Shown instead of the name that this type of column normally has */
	title?: string;
};

export interface DeckConfig {
	readonly id: string;
	name: string;
	emoji: string;
	panes: PaneConfig[];
}

export const getPaneSizeWidth = (size: PaneSize): number => {
	if (size === PaneSize.MEDIUM) {
		return 384;
	}
	if (size === PaneSize.LARGE) {
		return 480;
	}

	return 336;
};

/** What a column's post type filter and grid view add to its timeline, leaving out what's off */
export const getColumnViewParams = (pane: PostTypePaneConfig & { showQuotes?: boolean }): PostTypeParams => {
	const grid = !!pane.grid;
	const postTypes = resolvePostTypes(pane.postTypes, { grid, showQuotes: pane.showQuotes !== false });

	return { ...(postTypes && { postTypes }), ...(grid && { grid: true }) };
};
