import { FILTER_ALL, FILTER_MENTIONS, FILTER_QUOTES, FILTER_REPLIES } from '~/api/queries/get-notifications';

import {
	type NewPane,
	type NotificationsPaneConfig,
	PANE_TYPE_NOTIFICATIONS,
	PANE_TYPE_SEARCH,
	type SearchPaneConfig,
} from '~/desktop/globals/panes';

import { isValidTag } from './tag-groups';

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
