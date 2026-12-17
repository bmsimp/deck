import { createEffect, createRoot, untrack } from 'solid-js';

import type { AppBskyLabelerDefs } from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';

import { LabelerDefinitions } from '../classes/labeler-definitions';
import { getAccountLabelers } from '../moderation/options';
import { interpretServiceDefinition } from '../moderation/service';
import { type ModerationStatus, getModerationStatus } from '../moderation/status';

import { multiagent, publicAppView } from './agent';
import { accountPreferences } from './preferences';

/** Columns can be waiting for these, see `getAccountModerationStatus`. */
const REQUEST_TIMEOUT = 10_000;

export const labelerDefinitions = new LabelerDefinitions({
	storage: localStorage,
	fetch: async (dids) => {
		const data = await ok(
			publicAppView.get('app.bsky.labeler.getServices', {
				signal: AbortSignal.timeout(REQUEST_TIMEOUT),
				params: { dids: dids, detailed: true },
			}),
		);

		return (data.views as AppBskyLabelerDefs.LabelerViewDetailed[]).map(interpretServiceDefinition);
	},
});

/** Every labeler that applies to at least one account. Reactive. */
export const getUsedLabelers = (): Did[] => {
	const dids = multiagent.accounts.flatMap((acc) => getAccountLabelers(accountPreferences.get(acc.did)));

	// Without accounts there's still Bluesky's own
	return [...new Set([...getAccountLabelers(undefined), ...dids])];
};

/** How much of an account's moderation applies right now. Reactive. */
export const getAccountModerationStatus = (did: Did): ModerationStatus | 'signed-out' => {
	if (!multiagent.accounts.some((acc) => acc.did === did)) {
		return 'signed-out';
	}

	return getModerationStatus(
		accountPreferences.get(did),
		accountPreferences.getError(did),
		labelerDefinitions,
	);
};

/** Tries again to read what's missing for an account. */
export const retryAccountModeration = async (did: Did): Promise<void> => {
	if (accountPreferences.get(did) === undefined) {
		// The error is kept by the store
		await accountPreferences.refresh(did).catch(() => {});
	}

	await labelerDefinitions.retry(getAccountLabelers(accountPreferences.get(did)));
};

/** Sends each account its own labelers, and keeps their definitions at hand. */
export const startLabelerSync = () => {
	multiagent.getLabelers = (did) => untrack(() => getAccountLabelers(accountPreferences.get(did)));

	createRoot(() => {
		createEffect(() => {
			const dids = getUsedLabelers();
			untrack(() => labelerDefinitions.ensure(dids));
		});
	});

	window.addEventListener('focus', () => labelerDefinitions.retry(getUsedLabelers()));
	window.addEventListener('storage', (ev) => labelerDefinitions.handleStorageEvent(ev));
};
