import { type Component, lazy } from 'solid-js';

import {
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
	type PaneType,
} from '../../globals/panes';
import { UNKNOWN_COLUMN_FAILURE } from '../../lib/column-failure';

import PaneFailure from './PaneFailure';

export interface PaneRouterProps {
	pane: PaneConfig;
}

const components: Record<PaneType, Component> = {
	[PANE_TYPE_FEED]: lazy(() => import('./views/CustomFeedPane')),
	[PANE_TYPE_LIST]: lazy(() => import('./views/CustomListPane')),
	[PANE_TYPE_HOME]: lazy(() => import('./views/HomePane')),
	[PANE_TYPE_NOTIFICATIONS]: lazy(() => import('./views/NotificationsPane')),
	[PANE_TYPE_PROFILE]: lazy(() => import('./views/ProfilePane')),
	[PANE_TYPE_SEARCH]: lazy(() => import('./views/SearchPane')),
	[PANE_TYPE_THREAD]: lazy(() => import('./views/ThreadPane')),
	[PANE_TYPE_BOOKMARKS]: lazy(() => import('./views/BookmarksPane')),
	[PANE_TYPE_USER_SEARCH]: lazy(() => import('./views/UserSearchPane')),
	[PANE_TYPE_TRENDS]: lazy(() => import('./views/TrendsPane')),
	[PANE_TYPE_STARTER_PACK_SEARCH]: lazy(() => import('./views/StarterPackSearchPane')),
};

const PaneRouter = (props: PaneRouterProps) => {
	const pane = props.pane;

	const Component = components[pane.type];

	if (Component) {
		return <Component />;
	}

	return <PaneFailure failure={UNKNOWN_COLUMN_FAILURE} />;
};

export default PaneRouter;
