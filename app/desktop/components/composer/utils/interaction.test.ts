import { describe, expect, it } from 'vitest';

import { AppBskyFeedPostgate, AppBskyFeedThreadgate } from '@atcute/bluesky';
import { is } from '@atcute/lexicons';

import type { InteractionSettings } from '~/api/interaction-settings';

import { buildGateWrites, getDraftGate, resolveInteractionSettings } from './interaction';

const UID = 'did:plc:mememememememememememe';

const FOLLOWERS_ONLY: InteractionSettings = {
	gate: { type: 'c', mentions: false, follows: false, followers: true, lists: [] },
	quotesDisabled: true,
};

describe('resolveInteractionSettings', () => {
	const untouched = { reply: undefined, gate: undefined, quotesDisabled: undefined };

	it("uses the posting account's defaults over this device's", () => {
		expect(resolveInteractionSettings(untouched, FOLLOWERS_ONLY, 'm')).toEqual(FOLLOWERS_ONLY);
	});

	it("falls back to this device's default for accounts without any", () => {
		expect(resolveInteractionSettings(untouched, undefined, 'm')).toEqual({
			gate: { type: 'm' },
			quotesDisabled: false,
		});
	});

	it('keeps each choice made in the composer', () => {
		expect(resolveInteractionSettings({ ...untouched, gate: { type: 'e' } }, FOLLOWERS_ONLY, 'm')).toEqual({
			gate: { type: 'e' },
			quotesDisabled: true,
		});

		expect(resolveInteractionSettings({ ...untouched, quotesDisabled: false }, FOLLOWERS_ONLY, 'm')).toEqual({
			gate: FOLLOWERS_ONLY.gate,
			quotesDisabled: false,
		});
	});

	it('never limits who can reply to a reply', () => {
		const state = { ...untouched, reply: `at://${UID}/app.bsky.feed.post/3mabcpost22222` };

		expect(resolveInteractionSettings(state, FOLLOWERS_ONLY, 'm')).toEqual({
			gate: { type: 'e' },
			quotesDisabled: true,
		});
	});
});

describe('getDraftGate', () => {
	it('keeps what was chosen', () => {
		expect(getDraftGate({ gate: { type: 'm' }, quotesDisabled: undefined }, 'm')).toEqual({ type: 'm' });
		expect(getDraftGate({ gate: undefined, quotesDisabled: undefined }, 'm')).toBeUndefined();
	});

	it("doesn't take the default that older drafts were saved with for a choice", () => {
		expect(getDraftGate({ gate: { type: 'e' } }, 'e')).toBeUndefined();
		expect(getDraftGate({ gate: { type: 'f' } }, 'e')).toEqual({ type: 'f' });
	});
});

describe('buildGateWrites', () => {
	const rkeys = ['3mabcdefghi22', '3mabcdefghi23'];
	const createdAt = '2026-12-16T10:00:00.000Z';

	it('limits replies to the thread, and quotes of every post in it', () => {
		const writes = buildGateWrites(UID, rkeys, FOLLOWERS_ONLY, createdAt);

		expect(writes.map((write) => [write.collection, write.rkey])).toEqual([
			['app.bsky.feed.threadgate', rkeys[0]],
			['app.bsky.feed.postgate', rkeys[0]],
			['app.bsky.feed.postgate', rkeys[1]],
		]);

		const [threadgate, ...postgates] = writes.map((write) => write.value);

		expect(is(AppBskyFeedThreadgate.mainSchema, threadgate)).toBe(true);
		expect(threadgate).toMatchObject({
			post: `at://${UID}/app.bsky.feed.post/${rkeys[0]}`,
			allow: [{ $type: 'app.bsky.feed.threadgate#followerRule' }],
		});

		for (const [index, postgate] of postgates.entries()) {
			expect(is(AppBskyFeedPostgate.mainSchema, postgate)).toBe(true);
			expect(postgate).toMatchObject({
				post: `at://${UID}/app.bsky.feed.post/${rkeys[index]}`,
				embeddingRules: [{ $type: 'app.bsky.feed.postgate#disableRule' }],
			});
		}
	});

	it('writes no records when everyone can interact', () => {
		expect(buildGateWrites(UID, rkeys, { gate: { type: 'e' }, quotesDisabled: false }, createdAt)).toEqual(
			[],
		);
	});
});
