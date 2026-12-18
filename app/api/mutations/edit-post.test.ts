import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppBskyFeedDefs } from '@atcute/bluesky';

import { mergePost } from '../stores/posts';
import { getPostEdit } from '../utils/post-edit';

import { EditNotAcceptedError, PostChangedError, editPost, isEditRejected } from './edit-post';

const UID = 'did:plc:mememememememememememe';
const OTHER_UID = 'did:plc:alicealicealicealicealic';

/** A repository that checks `swapRecord`, and an AppView that may or may not take the edit. */
const server = vi.hoisted(() => ({
	records: new Map<string, { cid: string; value: any }>(),
	revision: 0,
	puts: [] as any[],
	/** Whether the AppView shows an edit, or keeps showing the old version */
	accepts: true,
	/** How many times getPosts still shows the old version before showing an accepted edit */
	lag: 0,
	views: new Map<string, any>(),
	edited: new Map<string, any>(),
	beforePut: undefined as (() => void) | undefined,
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
					get: async (nsid: string, { params }: any) => {
						if (nsid === 'app.bsky.feed.getPosts') {
							const posts = params.uris.map((uri: string) => {
								const edited = server.edited.get(uri);
								// The AppView shows an edit it accepts after a little while
								return edited && server.lag-- <= 0 ? edited : server.views.get(uri);
							});

							return { ok: true, status: 200, data: { posts } };
						}

						const record = server.records.get(`at://${params.repo}/${params.collection}/${params.rkey}`);
						return record
							? { ok: true, status: 200, data: { uri: '', ...record } }
							: fail(400, 'RecordNotFound');
					},
					post: async (_nsid: string, { input }: any) => {
						server.beforePut?.();

						if (input.repo !== did) {
							return fail(403, 'Forbidden');
						}

						const uri = `at://${input.repo}/${input.collection}/${input.rkey}`;
						if (server.records.get(uri)?.cid !== input.swapRecord) {
							return fail(400, 'InvalidSwap');
						}

						const cid = `bafyedit${server.revision++}`;
						server.puts.push(input);
						server.records.set(uri, { cid, value: input.record });

						if (server.accepts) {
							server.edited.set(uri, {
								...server.views.get(uri),
								cid,
								record: input.record,
								editedAt: '2026-12-17T12:01:00.000Z',
							});
						}

						return { ok: true, status: 200, data: { uri, cid } };
					},
				},
			}),
		},
	};
});

let count = 0;

/** A post of ours, on the server and in the AppView */
const publish = (text: string, extra?: object) => {
	const uri = `at://${UID}/app.bsky.feed.post/post${count++}`;
	const cid = `bafyoriginal${count}`;
	const record = { $type: 'app.bsky.feed.post', text, createdAt: '2026-12-17T12:00:00.000Z', ...extra };

	const view = {
		uri,
		cid,
		author: { did: UID, handle: 'me.test' },
		record,
		indexedAt: '2026-12-17T12:00:00.000Z',
	} as AppBskyFeedDefs.PostView;

	server.records.set(uri, { cid, value: record });
	server.views.set(uri, view);

	return view;
};

const FAST = { interval: 1, timeout: 50 };

beforeEach(() => {
	server.records.clear();
	server.views.clear();
	server.edited.clear();
	server.puts = [];
	server.accepts = true;
	server.lag = 0;
	server.beforePut = undefined;
});

describe('editPost', () => {
	it('saves the edit with swapRecord, and shows it once Bluesky does', async () => {
		server.lag = 2;

		const view = publish('hello world', { langs: ['en'], tags: ['hidden'] });
		const post = mergePost(UID, view);
		// The same post, as another account's column has it
		const theirs = mergePost(OTHER_UID, view);

		await editPost(post, { ...getPostEdit(post.record.value), text: 'hello there world' }, FAST);

		expect(server.puts).toHaveLength(1);
		expect(server.puts[0]).toMatchObject({ swapRecord: view.cid, rkey: view.uri.split('/').at(-1) });
		// Only the text changed
		expect(server.puts[0].record).toEqual({ ...view.record, text: 'hello there world' });

		for (const copy of [post, theirs]) {
			expect(copy.record.value.text).toBe('hello there world');
			expect(copy.cid.value).toBe(server.records.get(view.uri)!.cid);
			expect(copy.editedAt.value).toBe('2026-12-17T12:01:00.000Z');
		}
	});

	it("doesn't write when the post changed since it was loaded", async () => {
		const view = publish('hello');
		const post = mergePost(UID, view);

		server.records.set(view.uri, { cid: 'bafysomethingelse', value: { ...view.record, text: 'changed' } });

		await expect(editPost(post, { ...getPostEdit(post.record.value), text: 'hi' }, FAST)).rejects.toThrow(
			PostChangedError,
		);
		expect(server.puts).toHaveLength(0);
	});

	it("doesn't write when the post was deleted", async () => {
		const view = publish('hello');
		const post = mergePost(UID, view);

		server.records.delete(view.uri);

		await expect(editPost(post, { ...getPostEdit(post.record.value), text: 'hi' }, FAST)).rejects.toThrow(
			PostChangedError,
		);
		expect(server.puts).toHaveLength(0);
	});

	it('says the post changed when the swap fails', async () => {
		const view = publish('hello');
		const post = mergePost(UID, view);

		server.beforePut = () => {
			server.records.set(view.uri, { cid: 'bafyraced', value: view.record });
		};

		await expect(editPost(post, { ...getPostEdit(post.record.value), text: 'hi' }, FAST)).rejects.toThrow(
			PostChangedError,
		);
		expect(server.puts).toHaveLength(0);
		expect(post.record.value.text).toBe('hello');
	});

	it('says so when Bluesky never shows the edit, and stops offering it', async () => {
		server.accepts = false;

		const view = publish('hello');
		const post = mergePost(UID, view);

		expect(isEditRejected(post.uri)).toBe(false);

		await expect(editPost(post, { ...getPostEdit(post.record.value), text: 'hi' }, FAST)).rejects.toThrow(
			EditNotAcceptedError,
		);

		expect(post.record.value.text).toBe('hello');
		expect(post.editedAt.value).toBeUndefined();
		expect(isEditRejected(post.uri)).toBe(true);
	});

	it("refuses an edit that Bluesky wouldn't take, without writing", async () => {
		const view = publish('hello');
		const post = mergePost(UID, view);

		await expect(
			editPost(post, { ...getPostEdit(post.record.value), text: 'hello #new' }, FAST),
		).rejects.toThrow(/links, mentions and hashtags/i);
		expect(server.puts).toHaveLength(0);
	});
});
