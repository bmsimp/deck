import { expect, it } from 'vitest';

import { getQuerySuggestions } from './search-suggestions';

it('offers post, user and starter pack searches, with post search first so Enter opens it', () => {
	expect(getQuerySuggestions('  cat people ')).toEqual([
		{ type: 'search', query: 'cat people' },
		{ type: 'user-search', query: 'cat people' },
		{ type: 'starter-pack-search', query: 'cat people' },
	]);
});

it('offers nothing before anything is typed', () => {
	expect(getQuerySuggestions('   ')).toEqual([]);
});
