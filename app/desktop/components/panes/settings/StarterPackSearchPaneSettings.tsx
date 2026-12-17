import type { StarterPackSearchPaneConfig } from '../../../globals/panes';
import { usePaneContext } from '../PaneContext';

import SearchQueryInput from './SearchQueryInput';

const StarterPackSearchPaneSettings = () => {
	const { pane } = usePaneContext<StarterPackSearchPaneConfig>();

	return <SearchQueryInput value={pane.query} onChange={(next) => (pane.query = next)} />;
};

export default StarterPackSearchPaneSettings;
