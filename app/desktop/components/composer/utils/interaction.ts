import type { ComAtprotoRepoApplyWrites } from '@atcute/atproto';
import type { $type, Did, ResourceUri } from '@atcute/lexicons';

import {
	type GateState,
	type InteractionSettings,
	buildEmbeddingRules,
	buildGateRules,
	createPostgate,
	createThreadgate,
} from '~/api/interaction-settings';

import type { PreferencesSchema } from '~/desktop/globals/settings';

import type { SerializedComposerState } from './draft-db';
import type { ComposerState } from './state';

type CreateWrite = $type.enforce<ComAtprotoRepoApplyWrites.Create>;

export type DeviceGate = PreferencesSchema['ui']['defaultReplyGate'];

/** What new posts start out with. */
export const getDefaultInteractionSettings = (
	/** From the preferences of the account that's posting */
	accountDefaults: InteractionSettings | undefined,
	/** For accounts that don't have any defaults */
	deviceGate: DeviceGate,
): InteractionSettings => {
	return accountDefaults ?? { gate: { type: deviceGate }, quotesDisabled: false };
};

/** What applies to the posts being written, from choices made in the composer and the defaults. */
export const resolveInteractionSettings = (
	state: Pick<ComposerState, 'reply' | 'gate' | 'quotesDisabled'>,
	accountDefaults: InteractionSettings | undefined,
	deviceGate: DeviceGate,
): InteractionSettings => {
	const defaults = getDefaultInteractionSettings(accountDefaults, deviceGate);

	return {
		// It's up to the thread's author who can reply to it
		gate: state.reply ? { type: 'e' } : (state.gate ?? defaults.gate),
		quotesDisabled: state.quotesDisabled ?? defaults.quotesDisabled,
	};
};

/** The gate that was chosen for a draft, `undefined` if it should use the defaults. */
export const getDraftGate = (
	draft: Pick<SerializedComposerState, 'gate' | 'quotesDisabled'>,
	deviceGate: DeviceGate,
): GateState | undefined => {
	// Older drafts were always saved with a gate, even if it was only the default
	const isOlder = !('quotesDisabled' in draft);

	return isOlder && draft.gate?.type === deviceGate ? undefined : draft.gate;
};

/** Creates the records that go along with the new posts, `rkeys` are the ones of the posts. */
export const buildGateWrites = (
	uid: Did,
	rkeys: string[],
	{ gate, quotesDisabled }: InteractionSettings,
	createdAt: string,
): CreateWrite[] => {
	const writes: CreateWrite[] = [];
	const getPostUri = (rkey: string): ResourceUri => `at://${uid}/app.bsky.feed.post/${rkey}`;

	const rules = buildGateRules(gate);
	if (rules) {
		writes.push({
			$type: 'com.atproto.repo.applyWrites#create',
			collection: 'app.bsky.feed.threadgate',
			rkey: rkeys[0],
			value: { ...createThreadgate(getPostUri(rkeys[0]), createdAt), allow: rules },
		});
	}

	if (quotesDisabled) {
		for (const rkey of rkeys) {
			writes.push({
				$type: 'com.atproto.repo.applyWrites#create',
				collection: 'app.bsky.feed.postgate',
				rkey: rkey,
				value: { ...createPostgate(getPostUri(rkey), createdAt), embeddingRules: buildEmbeddingRules(true) },
			});
		}
	}

	return writes;
};
