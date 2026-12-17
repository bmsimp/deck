import { createEffect, createRoot, untrack } from 'solid-js';

import type { AppBskyActorPutPreferences } from '@atcute/bluesky';
import { ok } from '@atcute/client';

import { AccountPreferencesStore, createLocalRunner } from '../classes/account-preferences';
import type { RawPreference } from '../preferences';

import { multiagent } from './agent';

/**
 * Edits wait for each other, so a request that never finishes would block them
 * all. Doesn't cover a token refresh that happens along the way.
 */
const REQUEST_TIMEOUT = 30_000;

export const accountPreferences = new AccountPreferencesStore({
	storage: localStorage,
	isSignedIn: (did) => multiagent.accounts.some((acc) => acc.did === did),
	runExclusive:
		navigator.locks !== undefined
			? async (name, fn) => await navigator.locks.request(name, fn)
			: createLocalRunner(),

	connect: async (did) => {
		const { rpc } = await multiagent.connect(did);

		return {
			async read() {
				const data = await ok(
					rpc.get('app.bsky.actor.getPreferences', {
						signal: AbortSignal.timeout(REQUEST_TIMEOUT),
						params: {},
					}),
				);

				return data.preferences as RawPreference[];
			},
			async write(prefs) {
				await ok(
					rpc.post('app.bsky.actor.putPreferences', {
						as: null,
						signal: AbortSignal.timeout(REQUEST_TIMEOUT),
						input: {
							// Has members that the lexicon doesn't know about.
							preferences: prefs as AppBskyActorPutPreferences.$input['preferences'],
						},
					}),
				);
			},
		};
	},
});

/** Keeps the preferences of every signed-in account up to date. */
export const startPreferencesSync = () => {
	createRoot(() => {
		createEffect(() => {
			const dids = multiagent.accounts.map((acc) => acc.did);
			untrack(() => accountPreferences.syncAccounts(dids));
		});
	});

	window.addEventListener('focus', () => {
		accountPreferences.refreshStale(multiagent.accounts.map((acc) => acc.did));
	});

	window.addEventListener('storage', (ev) => accountPreferences.handleStorageEvent(ev));
};
