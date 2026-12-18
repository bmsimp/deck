import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppBskyFeedDefs } from '@atcute/bluesky';
import { ClientResponseError } from '@atcute/client';

import type { GateState } from '../interaction-settings';
import { isReplyHidden } from '../stores/hidden-replies';
import { mergePost } from '../stores/posts';

import {
	getInteractionSettings,
	updateInteractionSettings,
	updateQuoteDetached,
	updateReplyHidden,
} from './update-gates';

const UID = 'did:plc:mememememememememememe';
const OTHER_DID = 'did:plc:alicealicealicealicealic';

const THREADGATE = 'app.bsky.feed.threadgate';
const POSTGATE = 'app.bsky.feed.postgate';

/** A repository that checks `swapRecord` like the real server does. */
const server = vi.hoisted(() => ({
	records: new Map<string, { cid: string; value: any }>(),
	revision: 0,
	puts: 0,
	beforePut: undefined as (() => void) | undefined,
	getError: undefined as { status: number; error: string } | undefined,
}));

vi.mock('../globals/agent', () => {
	const fail = (status: number, error: string) => ({
		ok: false,
		status,
		data: { error },
		headers: new Headers(),
	});

	return {
		multiagent: {
			connect: async (did: string) => ({
				rpc: {
					get: async (_nsid: string, { params }: any) => {
						if (server.getError) {
							return fail(server.getError.status, server.getError.error);
						}

						const record = server.records.get(`${params.repo}/${params.collection}/${params.rkey}`);
						return record ? { ok: true, status: 200, data: record } : fail(400, 'RecordNotFound');
					},
					post: async (_nsid: string, { input }: any) => {
						server.beforePut?.();
						server.beforePut = undefined;

						if (input.repo !== did) {
							return fail(403, 'Forbidden');
						}

						const key = `${input.repo}/${input.collection}/${input.rkey}`;
						if (
							input.swapRecord !== undefined &&
							(server.records.get(key)?.cid ?? null) !== input.swapRecord
						) {
							return fail(400, 'InvalidSwap');
						}

						server.puts++;
						server.records.set(key, { cid: `cid${server.revision++}`, value: input.record });
						return { ok: true, status: 200, data: {} };
					},
				},
			}),
		},
	};
});

let count = 0;

const view = (did: string, extra?: Partial<AppBskyFeedDefs.PostView> & { reply?: object }) => {
	const { reply, ...rest } = extra ?? {};

	return {
		uri: `at://${did}/app.bsky.feed.post/post${count++}`,
		cid: 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
		author: { did, handle: 'someone.test' },
		record: { $type: 'app.bsky.feed.post', text: '', createdAt: '2026-12-16T10:00:00.000Z', reply },
		indexedAt: '2026-12-16T10:00:00.000Z',
		...rest,
	} as AppBskyFeedDefs.PostView;
};

const replyTo = (root: { uri: string }) => {
	const ref = { uri: root.uri, cid: 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' };
	return mergePost(UID, view(OTHER_DID, { reply: { root: ref, parent: ref } }));
};

const stored = (collection: string, uri: string) => {
	return server.records.get(`${UID}/${collection}/${uri.split('/').at(-1)}`)?.value;
};

const FOLLOWERS_ONLY: GateState = { type: 'c', mentions: false, follows: false, followers: true, lists: [] };

beforeEach(() => {
	server.records.clear();
	server.puts = 0;
	server.beforePut = undefined;
	server.getError = undefined;
});

describe('updateInteractionSettings', () => {
	it('saves both kinds of rules, which can then be read back', async () => {
		const post = mergePost(UID, view(UID));
		const settings = { gate: FOLLOWERS_ONLY, quotesDisabled: true };

		expect(await getInteractionSettings(post)).toEqual({ gate: { type: 'e' }, quotesDisabled: false });

		await updateInteractionSettings(post, settings);

		expect(stored(THREADGATE, post.uri)).toMatchObject({
			post: post.uri,
			allow: [{ $type: 'app.bsky.feed.threadgate#followerRule' }],
		});
		expect(stored(POSTGATE, post.uri)).toMatchObject({
			post: post.uri,
			embeddingRules: [{ $type: 'app.bsky.feed.postgate#disableRule' }],
		});
		expect(await getInteractionSettings(post)).toEqual(settings);
		expect(post.threadgate.value?.record).toEqual(stored(THREADGATE, post.uri));
	});

	it('writes nothing when nothing was changed', async () => {
		const post = mergePost(UID, view(UID));

		await updateInteractionSettings(post, { gate: { type: 'e' }, quotesDisabled: false });

		expect(server.puts).toBe(0);
	});

	it('leaves alone what was not changed', async () => {
		const post = mergePost(UID, view(UID));
		const rkey = post.uri.split('/').at(-1);
		const value = { $type: THREADGATE, post: post.uri, createdAt: '2026-12-16T10:00:00.000Z', allow: [] };
		server.records.set(`${UID}/${THREADGATE}/${rkey}`, { cid: 'elsewhere', value });

		await updateInteractionSettings(post, { quotesDisabled: true });

		expect(stored(THREADGATE, post.uri)).toEqual(value);
		expect(stored(POSTGATE, post.uri).embeddingRules).toHaveLength(1);
	});

	it('never limits replies from a post that is itself a reply', async () => {
		const ref = { uri: view(OTHER_DID).uri, cid: 'cid' };
		const post = mergePost(UID, view(UID, { reply: { root: ref, parent: ref } }));

		await updateInteractionSettings(post, { gate: FOLLOWERS_ONLY, quotesDisabled: true });

		expect(stored(THREADGATE, post.uri)).toBeUndefined();
		expect(stored(POSTGATE, post.uri)).toBeDefined();
	});

	it('does not overwrite a record that it could not read', async () => {
		const post = mergePost(UID, view(UID));
		server.getError = { status: 500, error: 'InternalServerError' };

		await expect(
			updateInteractionSettings(post, { gate: FOLLOWERS_ONLY, quotesDisabled: true }),
		).rejects.toBeInstanceOf(ClientResponseError);
		expect(server.puts).toBe(0);
	});
});

describe('updateReplyHidden', () => {
	it('hides a reply, and shows it again', async () => {
		const root = mergePost(UID, view(UID));
		const reply = replyTo(root);

		await updateReplyHidden(reply, true);
		expect(stored(THREADGATE, root.uri).hiddenReplies).toEqual([reply.uri]);
		expect(isReplyHidden(root.uri, reply.uri)).toBe(true);

		await updateReplyHidden(reply, false);
		expect(stored(THREADGATE, root.uri).hiddenReplies).toEqual([]);
		expect(isReplyHidden(root.uri, reply.uri)).toBe(false);
	});

	it('keeps both when two replies are hidden at once', async () => {
		const root = mergePost(UID, view(UID));
		const replies = [replyTo(root), replyTo(root)];

		await Promise.all(replies.map((reply) => updateReplyHidden(reply, true)));

		expect(stored(THREADGATE, root.uri).hiddenReplies).toEqual(replies.map((reply) => reply.uri));
	});

	it('keeps what another app changed in the meantime', async () => {
		const root = mergePost(UID, view(UID));
		const reply = replyTo(root);
		const rkey = root.uri.split('/').at(-1);

		server.beforePut = () => {
			server.records.set(`${UID}/${THREADGATE}/${rkey}`, {
				cid: 'elsewhere',
				value: { $type: THREADGATE, post: root.uri, createdAt: '2026-12-16T10:00:00.000Z', allow: [] },
			});
		};

		await updateReplyHidden(reply, true);

		expect(stored(THREADGATE, root.uri)).toMatchObject({ allow: [], hiddenReplies: [reply.uri] });
	});
});

describe('updateQuoteDetached', () => {
	it('detaches a quote, keeping its media', async () => {
		const quoted = view(UID);
		const media = { $type: 'app.bsky.embed.images#view', images: [] };
		const record = { $type: 'app.bsky.embed.record#viewRecord', uri: quoted.uri, value: {}, author: {} };

		const quote = mergePost(
			UID,
			view(OTHER_DID, {
				embed: { $type: 'app.bsky.embed.recordWithMedia#view', media, record: { record } } as any,
			}),
		);

		await updateQuoteDetached(quote, true);

		expect(stored(POSTGATE, quoted.uri).detachedEmbeddingUris).toEqual([quote.uri]);
		expect(quote.embed.value).toMatchObject({
			media,
			record: { record: { $type: 'app.bsky.embed.record#viewDetached', uri: quoted.uri, detached: true } },
		});

		// Can still be found, so that it can be undone
		await updateQuoteDetached(quote, false);
		expect(stored(POSTGATE, quoted.uri).detachedEmbeddingUris).toEqual([]);
	});
});
