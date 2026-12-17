import { describe, expect, it } from 'vitest';

import type { AppBskyFeedPostgate, AppBskyFeedThreadgate } from '@atcute/bluesky';

import {
	type GateState,
	areQuotesDisabled,
	buildGateRules,
	parseGateRules,
	setHiddenReply,
	setQuoteDetached,
	setQuotesDisabled,
	setReplyRules,
} from './interaction-settings';

const DID = 'did:plc:mememememememememememe';
const OTHER_DID = 'did:plc:alicealicealicealicealic';

const POST = `at://${DID}/app.bsky.feed.post/3mabcpost` as const;
const LIST = `at://${DID}/app.bsky.graph.list/3mabclist` as const;
const REPLY = `at://${OTHER_DID}/app.bsky.feed.post/3mabcreply` as const;
const OTHER_REPLY = `at://${OTHER_DID}/app.bsky.feed.post/3mabcother` as const;

const CREATED_AT = '2026-12-16T10:00:00.000Z';

const threadgate = (fields: object): AppBskyFeedThreadgate.Main => {
	return { $type: 'app.bsky.feed.threadgate', post: POST, createdAt: CREATED_AT, ...fields };
};

const postgate = (fields: object): AppBskyFeedPostgate.Main => {
	return { $type: 'app.bsky.feed.postgate', post: POST, createdAt: CREATED_AT, ...fields };
};

const mentionRule = { $type: 'app.bsky.feed.threadgate#mentionRule' } as const;
const followingRule = { $type: 'app.bsky.feed.threadgate#followingRule' } as const;
const followerRule = { $type: 'app.bsky.feed.threadgate#followerRule' } as const;
const listRule = { $type: 'app.bsky.feed.threadgate#listRule', list: LIST } as const;
const disableRule = { $type: 'app.bsky.feed.postgate#disableRule' } as const;

const FOLLOWERS_ONLY: GateState = { type: 'c', mentions: false, follows: false, followers: true, lists: [] };
const NOBODY: GateState = { type: 'c', mentions: false, follows: false, followers: false, lists: [] };

describe('reply rules', () => {
	it('lets only followers reply', () => {
		expect(buildGateRules(FOLLOWERS_ONLY)).toEqual([followerRule]);
		expect(parseGateRules([followerRule])).toEqual(FOLLOWERS_ONLY);
	});

	it('tells everyone apart from nobody', () => {
		expect(buildGateRules({ type: 'e' })).toBeUndefined();
		expect(parseGateRules(undefined)).toEqual({ type: 'e' });

		expect(buildGateRules(NOBODY)).toEqual([]);
		expect(parseGateRules([])).toEqual(NOBODY);
	});

	it('reads a combination of rules', () => {
		expect(parseGateRules([mentionRule, followingRule, followerRule, listRule])).toEqual({
			type: 'c',
			mentions: true,
			follows: true,
			followers: true,
			lists: [LIST],
		});
	});

	it('accepts drafts from before followers could be chosen', () => {
		expect(buildGateRules({ type: 'c', mentions: true, follows: false, lists: [LIST] })).toEqual([
			mentionRule,
			listRule,
		]);
	});
});

describe('setReplyRules', () => {
	it('creates the record', () => {
		expect(setReplyRules(FOLLOWERS_ONLY)(undefined, POST)).toEqual({
			$type: 'app.bsky.feed.threadgate',
			post: POST,
			createdAt: expect.any(String),
			allow: [followerRule],
		});
	});

	it('keeps hidden replies and fields it does not know', () => {
		const existing = threadgate({ allow: [mentionRule], hiddenReplies: [REPLY], somethingNew: 1 });

		expect(setReplyRules(FOLLOWERS_ONLY)(existing, POST)).toEqual({ ...existing, allow: [followerRule] });
	});

	it('removes the rules when everyone can reply again', () => {
		const next = setReplyRules({ type: 'e' })(threadgate({ allow: [], hiddenReplies: [REPLY] }), POST);

		expect(next).toEqual(threadgate({ hiddenReplies: [REPLY] }));
		expect(next).not.toHaveProperty('allow');
	});

	it('saves nothing when the rules are the same, whatever their order', () => {
		const existing = threadgate({ allow: [followerRule, mentionRule] });
		const gate = parseGateRules([mentionRule, followerRule]);

		expect(setReplyRules(gate)(existing, POST)).toBeUndefined();
		expect(setReplyRules({ type: 'e' })(undefined, POST)).toBeUndefined();
	});
});

describe('setHiddenReply', () => {
	it('hides a reply without limiting who can reply', () => {
		const next = setHiddenReply(REPLY, true)(undefined, POST);

		expect(next?.hiddenReplies).toEqual([REPLY]);
		expect(next).not.toHaveProperty('allow');
	});

	it('only touches the reply it is about', () => {
		const existing = threadgate({ allow: [mentionRule], hiddenReplies: [OTHER_REPLY] });
		const both = threadgate({ allow: [mentionRule], hiddenReplies: [OTHER_REPLY, REPLY] });

		expect(setHiddenReply(REPLY, true)(existing, POST)).toEqual(both);
		expect(setHiddenReply(REPLY, false)(both, POST)).toEqual(existing);
	});

	it('saves nothing when there is nothing to change', () => {
		expect(setHiddenReply(REPLY, true)(threadgate({ hiddenReplies: [REPLY] }), POST)).toBeUndefined();
		expect(setHiddenReply(REPLY, false)(undefined, POST)).toBeUndefined();
	});

	it('refuses more replies than a thread can hide', () => {
		const full = Array.from({ length: 300 }, (_, i) => `at://${OTHER_DID}/app.bsky.feed.post/${i}`);

		expect(() => setHiddenReply(REPLY, true)(threadgate({ hiddenReplies: full }), POST)).toThrow(/300/);
	});
});

describe('setQuotesDisabled', () => {
	it('disables and enables quotes, keeping detached ones', () => {
		const existing = postgate({ detachedEmbeddingUris: [REPLY] });
		const disabled = postgate({ detachedEmbeddingUris: [REPLY], embeddingRules: [disableRule] });

		expect(setQuotesDisabled(true)(existing, POST)).toEqual(disabled);
		expect(areQuotesDisabled(disabled.embeddingRules)).toBe(true);

		const enabled = setQuotesDisabled(false)(disabled, POST);
		expect(enabled?.detachedEmbeddingUris).toEqual([REPLY]);
		expect(areQuotesDisabled(enabled?.embeddingRules)).toBe(false);
	});

	it('saves nothing when there is nothing to change', () => {
		expect(setQuotesDisabled(false)(undefined, POST)).toBeUndefined();
		expect(setQuotesDisabled(true)(postgate({ embeddingRules: [disableRule] }), POST)).toBeUndefined();
	});
});

describe('setQuoteDetached', () => {
	it('detaches and reattaches a quote, keeping the rules', () => {
		const existing = postgate({ embeddingRules: [disableRule] });
		const detached = postgate({ embeddingRules: [disableRule], detachedEmbeddingUris: [REPLY] });

		expect(setQuoteDetached(REPLY, true)(existing, POST)).toEqual(detached);
		expect(setQuoteDetached(REPLY, false)(detached, POST)?.detachedEmbeddingUris).toEqual([]);
		expect(setQuoteDetached(REPLY, true)(detached, POST)).toBeUndefined();
	});

	it('refuses more quotes than a post can detach', () => {
		const full = Array.from({ length: 50 }, (_, i) => `at://${OTHER_DID}/app.bsky.feed.post/${i}`);

		expect(() => setQuoteDetached(REPLY, true)(postgate({ detachedEmbeddingUris: full }), POST)).toThrow(
			/50/,
		);
	});
});
