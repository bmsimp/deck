import type { Did } from '@atcute/lexicons';

import type { SavedFeedInfo } from '~/api/queries/get-saved-feeds';

import {
	type DeckConfig,
	type NewPane,
	PANE_TYPE_FEED,
	PANE_TYPE_HOME,
	PANE_TYPE_LIST,
	type PaneConfig,
} from '~/desktop/globals/panes';

import { createFeedPane, createHomePane, createListPane } from './pane-presets';

/**
 * Whether the deck already has a column for this saved feed, for the same
 * account. Following counts as there if the account has any Home column.
 */
export const isSavedFeedInDeck = (deck: DeckConfig, uid: Did, row: SavedFeedInfo): boolean => {
	return deck.panes.some((pane) => {
		if (pane.uid !== uid) {
			return false;
		}

		switch (row.type) {
			case 'timeline':
				return pane.type === PANE_TYPE_HOME;
			case 'feed':
				return pane.type === PANE_TYPE_FEED && pane.feed.uri === row.uri;
			case 'list':
				return pane.type === PANE_TYPE_LIST && pane.list.uri === row.uri;
		}
	});
};

/** The column a saved feed becomes, set up the same as one added by hand. */
export const createSavedFeedPane = (row: SavedFeedInfo): NewPane<PaneConfig> => {
	switch (row.type) {
		case 'timeline':
			return createHomePane();
		case 'feed':
			return createFeedPane(row);
		case 'list':
			return createListPane(row);
	}
};
