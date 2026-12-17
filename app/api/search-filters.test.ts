import { describe, expect, it } from 'vitest';

import { getActiveSearchFilters, parseActors, parseDomains } from './search-filters';

describe('people typed into a search filter', () => {
	it('can be separated by spaces or commas, with or without an @', () => {
		expect(parseActors(' @Alice.test, bob.test  did:plc:carol,')).toEqual({
			values: ['alice.test', 'bob.test', 'did:plc:carol'],
			invalid: [],
		});
	});

	it('are only kept once', () => {
		expect(parseActors('alice.test @alice.test').values).toEqual(['alice.test']);
	});

	it('are reported when they are not a handle or DID', () => {
		expect(parseActors('alice bob.test')).toEqual({ values: ['bob.test'], invalid: ['alice'] });
	});

	it('can be empty', () => {
		expect(parseActors('  ')).toEqual({ values: [], invalid: [] });
	});
});

describe('websites typed into a search filter', () => {
	it('can be pasted as a link, as the search only matches bare domains', () => {
		expect(parseDomains('https://www.GitHub.com/bluesky-social?tab=1 www.example.com')).toEqual({
			values: ['github.com', 'example.com'],
			invalid: [],
		});
	});

	it('are reported when they are not a domain', () => {
		expect(parseDomains('github https:// a..b example.com')).toEqual({
			values: ['example.com'],
			invalid: ['github', 'https://', 'a..b'],
		});
	});
});

describe('active search filters', () => {
	it('leave out the ones that are unset', () => {
		expect(
			getActiveSearchFilters({ authors: [], since: undefined, hasMedia: false, languages: ['en'] }),
		).toEqual({ languages: ['en'] });
	});

	it('are undefined when there are none, like in columns made before they existed', () => {
		expect(getActiveSearchFilters({ authors: [], hasVideo: false })).toBeUndefined();
		expect(getActiveSearchFilters(undefined)).toBeUndefined();
	});

	it('are a copy, so later changes to the column do not reach a running search', () => {
		const authors = ['alice.test' as const];
		const active = getActiveSearchFilters({ authors });
		authors.push('bob.test' as any);

		expect(active).toEqual({ authors: ['alice.test'] });
	});
});
