import { FILTER_ALL, FILTER_MENTIONS, FILTER_QUOTES, FILTER_REPLIES } from '~/api/queries/get-notifications';

import {
	type CustomFeedPaneConfig,
	type CustomListPaneConfig,
	type HomePaneConfig,
	type NewPane,
	type NotificationsPaneConfig,
	PANE_TYPE_FEED,
	PANE_TYPE_HOME,
	PANE_TYPE_LIST,
	PANE_TYPE_NOTIFICATIONS,
	PANE_TYPE_SEARCH,
	type SearchPaneConfig,
} from '~/desktop/globals/panes';

import { isValidTag } from './tag-groups';

// Starting settings for columns added from the Add column dialog.

export const createHomePane = (): NewPane<HomePaneConfig> => {
	return { type: PANE_TYPE_HOME, showReplies: 'follows', showReposts: true, showQuotes: true };
};

export const createFeedPane = (feed: { uri: string; name: string }): NewPane<CustomFeedPaneConfig> => {
	return {
		type: PANE_TYPE_FEED,
		feed: { uri: feed.uri, name: feed.name },
		showReplies: true,
		showReposts: true,
		showQuotes: true,
		infoVisible: true,
	};
};

export const createListPane = (list: { uri: string; name: string }): NewPane<CustomListPaneConfig> => {
	return {
		type: PANE_TYPE_LIST,
		list: { uri: list.uri, name: list.name },
		showReplies: true,
		showQuotes: true,
		infoVisible: true,
	};
};

// Columns that are offered under a name of their own, but are another type of
// column with certain settings.

export const createMentionsPane = (): NewPane<NotificationsPaneConfig> => {
	return {
		type: PANE_TYPE_NOTIFICATIONS,
		title: 'Mentions',
		mask: FILTER_ALL & ~(FILTER_MENTIONS | FILTER_REPLIES | FILTER_QUOTES),
	};
};

/** Returns nothing if the input isn't a single hashtag. The `#` is optional. */
export const createHashtagPane = (input: string): NewPane<SearchPaneConfig> | undefined => {
	const tag = input.trim().replace(/^[#＃]/, '');

	if (!isValidTag(tag) || /[\s#＃]/.test(tag)) {
		return;
	}

	return { type: PANE_TYPE_SEARCH, query: `#${tag}`, sort: 'latest' };
};
