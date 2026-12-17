import type { AppBskyFeedPostgate, AppBskyFeedThreadgate } from '@atcute/bluesky';
import type { $type, ResourceUri } from '@atcute/lexicons';

import { dequal } from '~/utils/dequal';
import { mapDefined } from '~/utils/misc';

/**
 * Who can interact with a post. Reply rules and hidden replies are in the thread's
 * threadgate record, quote rules and detached quotes in each post's postgate record.
 */

export interface GateStateEveryone {
	type: 'e';
}

export interface GateStateMentionedOnly {
	type: 'm';
}

export interface GateStateFollowedOnly {
	type: 'f';
}

/** Nobody can reply if it doesn't allow anyone. */
export interface GateStateCustom {
	type: 'c';
	mentions: boolean;
	follows: boolean;
	/** Missing from drafts saved before this could be chosen */
	followers?: boolean;
	lists: ResourceUri[];
}

export type GateState = GateStateEveryone | GateStateMentionedOnly | GateStateFollowedOnly | GateStateCustom;

export interface InteractionSettings {
	gate: GateState;
	quotesDisabled: boolean;
}

export type ReplyRule = NonNullable<AppBskyFeedThreadgate.Main['allow']>[number];
export type EmbeddingRule = NonNullable<AppBskyFeedPostgate.Main['embeddingRules']>[number];

/** Returns the record to save, or `undefined` if there's nothing to change. */
export type GateEdit<T> = (existing: T | undefined, post: ResourceUri) => T | undefined;

export const MAX_REPLY_RULES = 5;

const MAX_HIDDEN_REPLIES = 300;
const MAX_DETACHED_QUOTES = 50;

/** `undefined` lets everyone reply, while an empty list lets nobody. */
export const buildGateRules = (state: GateState): $type.enforce<ReplyRule>[] | undefined => {
	switch (state.type) {
		case 'e':
			return undefined;
		case 'm':
			return [{ $type: 'app.bsky.feed.threadgate#mentionRule' }];
		case 'f':
			return [{ $type: 'app.bsky.feed.threadgate#followingRule' }];
	}

	const rules: $type.enforce<ReplyRule>[] = [];

	if (state.mentions) {
		rules.push({ $type: 'app.bsky.feed.threadgate#mentionRule' });
	}
	if (state.follows) {
		rules.push({ $type: 'app.bsky.feed.threadgate#followingRule' });
	}
	if (state.followers) {
		rules.push({ $type: 'app.bsky.feed.threadgate#followerRule' });
	}
	for (const uri of state.lists) {
		rules.push({ $type: 'app.bsky.feed.threadgate#listRule', list: uri });
	}

	return rules;
};

export const parseGateRules = (rules: ReplyRule[] | undefined): GateState => {
	if (!rules) {
		return { type: 'e' };
	}

	const has = (type: ReplyRule['$type']) => rules.some((rule) => rule.$type === type);

	if (rules.length === 1) {
		if (has('app.bsky.feed.threadgate#followingRule')) {
			return { type: 'f' };
		}
		if (has('app.bsky.feed.threadgate#mentionRule')) {
			return { type: 'm' };
		}
	}

	return {
		type: 'c',
		mentions: has('app.bsky.feed.threadgate#mentionRule'),
		follows: has('app.bsky.feed.threadgate#followingRule'),
		followers: has('app.bsky.feed.threadgate#followerRule'),
		lists: mapDefined(rules, (rule) => {
			return rule.$type === 'app.bsky.feed.threadgate#listRule' ? rule.list : undefined;
		}),
	};
};

export const buildEmbeddingRules = (quotesDisabled: boolean): $type.enforce<EmbeddingRule>[] => {
	return quotesDisabled ? [{ $type: 'app.bsky.feed.postgate#disableRule' }] : [];
};

export const areQuotesDisabled = (rules: EmbeddingRule[] | undefined): boolean => {
	return !!rules?.some((rule) => rule.$type === 'app.bsky.feed.postgate#disableRule');
};

export const createThreadgate = (
	post: ResourceUri,
	createdAt = new Date().toISOString(),
): AppBskyFeedThreadgate.Main => {
	return { $type: 'app.bsky.feed.threadgate', post: post, createdAt: createdAt };
};

export const createPostgate = (
	post: ResourceUri,
	createdAt = new Date().toISOString(),
): AppBskyFeedPostgate.Main => {
	return { $type: 'app.bsky.feed.postgate', post: post, createdAt: createdAt };
};

export const setReplyRules = (gate: GateState): GateEdit<AppBskyFeedThreadgate.Main> => {
	const rules = buildGateRules(gate);

	return (existing, post) => {
		// Goes through the parser so that the order doesn't matter
		if (dequal(buildGateRules(parseGateRules(existing?.allow)), rules)) {
			return undefined;
		}

		const { allow: _, ...rest } = existing ?? createThreadgate(post);

		return rules ? { ...rest, allow: rules } : rest;
	};
};

export const setHiddenReply = (reply: ResourceUri, hidden: boolean): GateEdit<AppBskyFeedThreadgate.Main> => {
	return (existing, post) => {
		const next = toggle(existing?.hiddenReplies, reply, hidden);

		if (next && next.length > MAX_HIDDEN_REPLIES) {
			throw new Error(`A thread can't have more than ${MAX_HIDDEN_REPLIES} hidden replies`);
		}

		return next && { ...(existing ?? createThreadgate(post)), hiddenReplies: next };
	};
};

export const setQuotesDisabled = (disabled: boolean): GateEdit<AppBskyFeedPostgate.Main> => {
	return (existing, post) => {
		if (areQuotesDisabled(existing?.embeddingRules) === disabled) {
			return undefined;
		}

		return { ...(existing ?? createPostgate(post)), embeddingRules: buildEmbeddingRules(disabled) };
	};
};

export const setQuoteDetached = (
	quote: ResourceUri,
	detached: boolean,
): GateEdit<AppBskyFeedPostgate.Main> => {
	return (existing, post) => {
		const next = toggle(existing?.detachedEmbeddingUris, quote, detached);

		if (next && next.length > MAX_DETACHED_QUOTES) {
			throw new Error(`A post can't have more than ${MAX_DETACHED_QUOTES} detached quotes`);
		}

		return next && { ...(existing ?? createPostgate(post)), detachedEmbeddingUris: next };
	};
};

/** Returns `undefined` if it's already that way. */
const toggle = (
	uris: ResourceUri[] | undefined,
	uri: ResourceUri,
	included: boolean,
): ResourceUri[] | undefined => {
	const current = uris ?? [];

	if (current.includes(uri) === included) {
		return undefined;
	}

	return included ? [...current, uri] : current.filter((item) => item !== uri);
};
