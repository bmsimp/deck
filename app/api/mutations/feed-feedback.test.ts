import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Did } from '@atcute/lexicons';

import {
	type FeedFeedbackTarget,
	getFeedFeedbackStatus,
	isHiddenByFeedback,
	sendFeedFeedback,
} from './feed-feedback';

const UID = 'did:plc:mememememememememememe';
const OTHER_UID = 'did:plc:otherotherotherotherothe';
const FEED = 'at://did:plc:feedsfeedsfeedsfeedsfeed/app.bsky.feed.generator/cats';
const OTHER_FEED = 'at://did:plc:feedsfeedsfeedsfeedsfeed/app.bsky.feed.generator/dogs';
const SERVICE = 'did:web:cats.test';

interface Call {
	uid: string;
	proxy: string | undefined;
	name: string;
	input: object;
	answer: (status: number) => void;
}

const server = vi.hoisted(() => ({ calls: [] as Call[], permitted: true, reachable: true }));

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async (uid: string) => {
			if (!server.reachable) {
				throw new Error('offline');
			}

			const createClient = (proxy?: string) => ({
				clone: (options: { proxy: string }) => createClient(options.proxy),
				post: (name: string, { input }: { input: object }) => {
					return new Promise((resolve) => {
						const answer = (status: number) => {
							const ok = status === 200;
							const data = ok ? null : { error: 'UpstreamFailure' };
							resolve({ ok, status, headers: new Headers(), data });
						};

						server.calls.push({ uid, proxy, name, input, answer });
					});
				},
			});

			return { rpc: createClient(), canSendFeedFeedback: () => server.permitted };
		},
	},
}));

let count = 0;
const createTarget = (overrides?: Partial<FeedFeedbackTarget>): FeedFeedbackTarget => ({
	uid: UID as Did,
	feed: FEED,
	service: SERVICE,
	post: `at://did:plc:alicealicealicealicealic/app.bsky.feed.post/post${count++}`,
	feedContext: 'topic:cats',
	reqId: 'req-1',
	...overrides,
});

/** Waits for this many requests to have reached the server */
const waitForCalls = async (length: number) => {
	await vi.waitFor(() => expect(server.calls).toHaveLength(length));
	return server.calls;
};

beforeEach(() => {
	server.calls = [];
	server.permitted = true;
	server.reachable = true;
});

describe('sendFeedFeedback', () => {
	it.each([
		['more', 'app.bsky.feed.defs#requestMore'],
		['less', 'app.bsky.feed.defs#requestLess'],
	] as const)("sends '%s' to the service that runs the feed", async (kind, event) => {
		const target = createTarget();
		const promise = sendFeedFeedback(target, kind);

		const [call] = await waitForCalls(1);
		call.answer(200);

		expect(await promise).toBe('sent');
		expect(getFeedFeedbackStatus(target)).toBe(kind);

		expect(call).toMatchObject({
			uid: UID,
			proxy: 'did:web:cats.test#bsky_fg',
			name: 'app.bsky.feed.sendInteractions',
		});
		expect(call.input).toEqual({
			feed: FEED,
			interactions: [{ item: target.post, event, feedContext: 'topic:cats', reqId: 'req-1' }],
		});
	});

	it('only reports "more" as sent once the feed has accepted it', async () => {
		const target = createTarget();
		const promise = sendFeedFeedback(target, 'more');

		const [call] = await waitForCalls(1);
		expect(getFeedFeedbackStatus(target)).toBe(undefined);

		call.answer(502);

		expect(await promise).toBe('failed');
		expect(getFeedFeedbackStatus(target)).toBe('failed');
		expect(isHiddenByFeedback(target)).toBe(false);
	});

	it("doesn't send anything without permission, so that the account can sign in again", async () => {
		server.permitted = false;
		const target = createTarget();

		expect(await sendFeedFeedback(target, 'less')).toBe('not-permitted');

		expect(server.calls).toEqual([]);
		expect(isHiddenByFeedback(target)).toBe(false);
		expect(getFeedFeedbackStatus(target)).toBe(undefined);
	});
});

describe('a post to show less of', () => {
	it('is hidden right away, and stays hidden', async () => {
		const target = createTarget();

		const promise = sendFeedFeedback(target, 'less');
		expect(isHiddenByFeedback(target)).toBe(true);

		(await waitForCalls(1))[0].answer(200);
		await promise;
		expect(isHiddenByFeedback(target)).toBe(true);
	});

	it.each(['the feed refuses', 'there is no connection'])('comes back when %s', async (why) => {
		server.reachable = why === 'the feed refuses';
		const target = createTarget();

		const promise = sendFeedFeedback(target, 'less');
		expect(isHiddenByFeedback(target)).toBe(true);

		if (server.reachable) {
			(await waitForCalls(1))[0].answer(502);
		}

		expect(await promise).toBe('failed');
		expect(isHiddenByFeedback(target)).toBe(false);
		expect(getFeedFeedbackStatus(target)).toBe('failed');
	});

	it('is only hidden from that feed, for that account', async () => {
		const target = createTarget();

		const promise = sendFeedFeedback(target, 'less');
		(await waitForCalls(1))[0].answer(200);
		await promise;

		expect(isHiddenByFeedback({ ...target, feed: OTHER_FEED })).toBe(false);
		expect(isHiddenByFeedback({ ...target, uid: OTHER_UID as Did })).toBe(false);
		expect(isHiddenByFeedback(createTarget())).toBe(false);
	});

	it.each([200, 502])('stays hidden when an earlier "more" is answered late (%i)', async (status) => {
		const target = createTarget();

		const more = sendFeedFeedback(target, 'more');
		await waitForCalls(1);
		const less = sendFeedFeedback(target, 'less');
		const calls = await waitForCalls(2);

		calls[1].answer(200);
		await less;
		calls[0].answer(status);
		await more;

		expect(isHiddenByFeedback(target)).toBe(true);
	});
});
