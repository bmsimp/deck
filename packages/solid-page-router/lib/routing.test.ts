import { describe, expect, it } from 'vitest';

import { type RouteDefinition, createBranches, getRouteMatches } from './routing';

// Same shape as the desktop app's route table (app/desktop/main.tsx): a static
// two-segment callback route next to a nested parametric deck route.
const routes: RouteDefinition[] = [
	{ path: '/oauth/callback' },
	{
		path: '/',
		children: [{ path: '/' }, { path: '/decks/:deck' }],
	},
];

const match = (location: string) => {
	const matches = getRouteMatches(createBranches(routes), location);
	const leaf = matches.at(-1);

	return leaf && { path: leaf.route.originalPath, params: leaf.params };
};

describe('route matching', () => {
	// Regression for #51: /oauth/callback outranked /decks/:deck for any
	// two-segment path because static segments were never compared.
	it('sends /decks/<id> to the deck route, not /oauth/callback', () => {
		expect(match('/decks/3kabc123')).toEqual({ path: '/decks/:deck', params: { deck: '3kabc123' } });
	});

	it('sends /oauth/callback to the callback route', () => {
		expect(match('/oauth/callback')).toEqual({ path: '/oauth/callback', params: {} });
	});

	it('matches static segments case-insensitively', () => {
		expect(match('/OAuth/Callback')).toEqual({ path: '/oauth/callback', params: {} });
	});

	it('matches nothing when a static segment differs', () => {
		expect(match('/oauth/other')).toBeUndefined();
		expect(match('/nope/3kabc123')).toBeUndefined();
	});

	it('sends / to the empty view', () => {
		expect(match('/')).toEqual({ path: '/', params: {} });
	});
});
