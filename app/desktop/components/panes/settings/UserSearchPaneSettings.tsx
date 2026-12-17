import type { UserSearchPaneConfig } from '../../../globals/panes';
import { usePaneContext } from '../PaneContext';

import SearchQueryInput from './SearchQueryInput';

const UserSearchPaneSettings = () => {
	const { pane } = usePaneContext<UserSearchPaneConfig>();

	return <SearchQueryInput value={pane.query} onChange={(next) => (pane.query = next)} />;
};

export default UserSearchPaneSettings;
