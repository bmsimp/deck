/** A search that the search box offers to open as a column */
export interface QuerySuggestionItem {
	type: 'search' | 'user-search' | 'starter-pack-search';
	query: string;
}

/** The searches offered for what's typed in the search box. The first is what Enter opens. */
export const getQuerySuggestions = (input: string): QuerySuggestionItem[] => {
	const query = input.trim();

	if (!query) {
		return [];
	}

	return [
		{ type: 'search', query },
		{ type: 'user-search', query },
		{ type: 'starter-pack-search', query },
	];
};
