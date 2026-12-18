import type { Did } from '@atcute/lexicons';

import {
	LINK_FEED,
	LINK_LIST,
	LINK_POST,
	LINK_PROFILE,
	LINK_STARTER_PACK,
	LINK_TAG,
	type Linking,
} from '~/com/components/Link';

import {
	type CustomFeedPaneConfig,
	type CustomListPaneConfig,
	type NewPane,
	PANE_TYPE_FEED,
	PANE_TYPE_LIST,
	PANE_TYPE_PROFILE,
	PANE_TYPE_SEARCH,
	PANE_TYPE_THREAD,
	type PaneConfig,
	type ProfilePaneConfig,
	ProfilePaneTab,
	type SearchPaneConfig,
	type ThreadPaneConfig,
} from '../globals/panes';

/** A column to add, for the account `uid` */
export type NewColumn<T extends PaneConfig = PaneConfig> = NewPane<T> & { uid: Did };

// The configs that "Add as column" creates. The overlays use these too, so a
// modifier click and the button can't drift apart.

export const threadColumn = (uid: Did, actor: Did, rkey: string): NewColumn<ThreadPaneConfig> => {
	return { type: PANE_TYPE_THREAD, uid, thread: { actor, rkey } };
};

export const hashtagColumn = (
	uid: Did,
	tag: string,
	sort: 'top' | 'latest' = 'latest',
): NewColumn<SearchPaneConfig> => {
	return { type: PANE_TYPE_SEARCH, uid, query: `#${tag}`, sort };
};

export const profileColumn = (
	uid: Did,
	profile: { did: Did; handle: string },
): NewColumn<ProfilePaneConfig> => {
	return {
		type: PANE_TYPE_PROFILE,
		uid,
		profile: { did: profile.did, handle: profile.handle },
		tab: ProfilePaneTab.POSTS,
		tabVisible: true,
	};
};

export const feedColumn = (
	uid: Did,
	feed: { uri: string; name: string },
): NewColumn<CustomFeedPaneConfig> => {
	return {
		type: PANE_TYPE_FEED,
		uid,
		feed: { uri: feed.uri, name: feed.name },
		showReplies: true,
		showReposts: true,
		showQuotes: true,
		infoVisible: true,
	};
};

export const listColumn = (
	uid: Did,
	list: { uri: string; name: string },
): NewColumn<CustomListPaneConfig> => {
	return {
		type: PANE_TYPE_LIST,
		uid,
		list: { uri: list.uri, name: list.name },
		showReplies: true,
		showQuotes: true,
		infoVisible: true,
	};
};

/** A starter pack's column is its list. Without one it has no column. */
export const starterPackColumn = (
	uid: Did,
	pack: { name: string; list: string | undefined },
): NewColumn<CustomListPaneConfig> | undefined => {
	if (!pack.list) {
		return undefined;
	}

	return listColumn(uid, { uri: pack.list, name: pack.name });
};

/** Loads what a column needs that the link doesn't carry */
export interface LinkColumnLoaders {
	profile(uid: Did, actor: Did): Promise<{ did: Did; handle: string }>;
	feed(uid: Did, uri: string): Promise<{ uri: string; name: string }>;
	list(uid: Did, uri: string): Promise<{ uri: string; name: string }>;
	starterPack(uid: Did, uri: string): Promise<{ name: string; list: string | undefined }>;
}

const COLUMN_LINK_TYPES: ReadonlySet<Linking['type']> = new Set([
	LINK_POST,
	LINK_TAG,
	LINK_PROFILE,
	LINK_FEED,
	LINK_LIST,
	LINK_STARTER_PACK,
]);

/** Whether a modifier click on this link can open it as a column */
export const hasLinkColumn = (to: Linking): boolean => {
	return COLUMN_LINK_TYPES.has(to.type);
};

/**
 * The column a modifier click on `to` adds. Undefined when the link has no
 * column type, or its data can't be loaded; the overlay opens instead.
 */
export const resolveLinkColumn = async (
	uid: Did,
	to: Linking,
	loaders: LinkColumnLoaders,
): Promise<NewColumn | undefined> => {
	try {
		switch (to.type) {
			case LINK_POST:
				return threadColumn(uid, to.actor, to.rkey);
			case LINK_TAG:
				return hashtagColumn(uid, to.tag);
			case LINK_PROFILE:
				return profileColumn(uid, await loaders.profile(uid, to.actor));
			case LINK_FEED:
				return feedColumn(
					uid,
					await loaders.feed(uid, `at://${to.actor}/app.bsky.feed.generator/${to.rkey}`),
				);
			case LINK_LIST:
				return listColumn(uid, await loaders.list(uid, `at://${to.actor}/app.bsky.graph.list/${to.rkey}`));
			case LINK_STARTER_PACK:
				return starterPackColumn(
					uid,
					await loaders.starterPack(uid, `at://${to.actor}/app.bsky.graph.starterpack/${to.rkey}`),
				);
		}
	} catch {
		// Falls back to the overlay, which shows the error and a retry button.
	}

	return undefined;
};
