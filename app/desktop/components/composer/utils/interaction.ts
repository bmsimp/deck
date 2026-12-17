import type { ComAtprotoRepoApplyWrites } from '@atcute/atproto';
import type { AppBskyFeedPostgate, AppBskyFeedThreadgate } from '@atcute/bluesky';
import type { $type, Did, ResourceUri } from '@atcute/lexicons';

import { type InteractionSettings, buildEmbeddingRules, buildGateRules } from '~/api/interaction-settings';

import type { PreferencesSchema } from '~/desktop/globals/settings';

import type { ComposerState } from './state';

type CreateWrite = $type.enforce<ComAtprotoRepoApplyWrites.Create>;

/** What applies to the posts being written, from choices made in the composer and the defaults. */
export const resolveInteractionSettings = (
	state: Pick<ComposerState, 'reply' | 'gate' | 'quotesDisabled'>,
	/** From the preferences of the account that's posting */
	accountDefaults: InteractionSettings | undefined,
	/** For accounts that don't have any defaults */
	deviceGate: PreferencesSchema['ui']['defaultReplyGate'],
): InteractionSettings => {
	return {
		// It's up to the thread's author who can reply to it
		gate: state.reply ? { type: 'e' } : (state.gate ?? accountDefaults?.gate ?? { type: deviceGate }),
		quotesDisabled: state.quotesDisabled ?? accountDefaults?.quotesDisabled ?? false,
	};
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
		const record: AppBskyFeedThreadgate.Main = {
			$type: 'app.bsky.feed.threadgate',
			createdAt: createdAt,
			post: getPostUri(rkeys[0]),
			allow: rules,
		};

		writes.push({
			$type: 'com.atproto.repo.applyWrites#create',
			collection: 'app.bsky.feed.threadgate',
			rkey: rkeys[0],
			value: { ...record },
		});
	}

	if (quotesDisabled) {
		for (const rkey of rkeys) {
			const record: AppBskyFeedPostgate.Main = {
				$type: 'app.bsky.feed.postgate',
				createdAt: createdAt,
				post: getPostUri(rkey),
				embeddingRules: buildEmbeddingRules(true),
			};

			writes.push({
				$type: 'com.atproto.repo.applyWrites#create',
				collection: 'app.bsky.feed.postgate',
				rkey: rkey,
				value: { ...record },
			});
		}
	}

	return writes;
};
