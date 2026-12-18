import { getUniqueId } from '~/utils/misc';

import Radio from '~/com/components/inputs/Radio';

import type { SearchPaneConfig } from '../../../globals/panes';
import { usePaneContext } from '../PaneContext';

import SearchFilterSettings from './SearchFilterSettings';
import SearchQueryInput from './SearchQueryInput';

const SearchPaneSettings = () => {
	const { pane } = usePaneContext<SearchPaneConfig>();

	const id = getUniqueId();

	return (
		<div class="contents">
			<SearchQueryInput value={pane.query} onChange={(next) => (pane.query = next)} />

			<div class="flex flex-col border-b border-divider pb-5">
				<p class="p-4 text-sm font-bold">Order by</p>

				<div class="mx-4 flex flex-col gap-2 text-sm">
					<label class="flex items-center justify-between gap-2">
						<span>Latest</span>
						<Radio name={id} checked={pane.sort === 'latest'} onChange={() => (pane.sort = 'latest')} />
					</label>

					<label class="flex items-center justify-between gap-2">
						<span>Top</span>
						<Radio name={id} checked={pane.sort === 'top'} onChange={() => (pane.sort = 'top')} />
					</label>
				</div>
			</div>

			<SearchFilterSettings />
		</div>
	);
};

export default SearchPaneSettings;
