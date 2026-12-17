import { beforeEach, expect, it, vi } from 'vitest';

import { ClientResponseError } from '@atcute/client';

import { mergePost } from '../stores/posts';

import { PostVersionsNotFoundError, getPostVersions, getPostVersionsKey } from './get-post-versions';

const UID = 'did:plc:mememememememememememe';
const AUTHOR = 'did:plc:yfvwmnlztr4dwkb7hwz55r2g';
const URI = `at://${AUTHOR}/app.bsky.feed.post/3lbsazcqzdk2c`;

type Reply =
	| { ok: true; data: unknown }
	| { ok: false; status: number; data: { error: string; message?: string } };

const server = vi.hoisted(() => ({ calls: [] as unknown[], reply: undefined as unknown as Reply }));

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: () => {
			throw new Error(`An account's client was used`);
		},
	},
	publicAppView: {
		get: async (nsid: string, { params }: any) => {
			server.calls.push([nsid, params]);
			return { status: server.reply.ok ? 200 : server.reply.status, headers: new Headers(), ...server.reply };
		},
	},
}));

const view = (cid: string, text: string, extra?: object) => ({
	$type: 'app.bsky.feed.defs#postView',
	uri: URI,
	cid,
	author: { did: AUTHOR, handle: 'paul.bsky.social' },
	record: { $type: 'app.bsky.feed.post', text, createdAt: '2026-12-17T10:00:00.000Z' },
	indexedAt: '2026-12-17T10:00:01.000Z',
	likeCount: 0,
	repostCount: 0,
	quoteCount: 0,
	replyCount: 0,
	...extra,
});

const load = () => {
	return getPostVersions({
		queryKey: getPostVersionsKey(URI, 'cid-b'),
		signal: new AbortController().signal,
	} as any);
};

beforeEach(() => {
	server.calls = [];
});

it('asks the signed-out AppView for the versions, and builds the history from them', async () => {
	server.reply = {
		ok: true,
		data: {
			uri: URI,
			versions: [
				view('cid-b', 'hello world', { editedAt: '2026-12-17T10:03:00.000Z', likeCount: 2 }),
				view('cid-a', 'hello wrld', { likeCount: 9 }),
			],
		},
	};

	const history = await load();

	expect(server.calls).toEqual([['app.bsky.feed.getPostVersions', { uri: URI }]]);
	expect(history.map((v) => [v.cid, v.label, v.record.text, v.counts])).toEqual([
		['cid-b', 'Edited', 'hello world', [{ kind: 'likes', count: 2 }]],
		['cid-a', 'Original', 'hello wrld', [{ kind: 'likes', count: 9 }]],
	]);
});

it('is cached by the URI and the current CID, so a newer edit loads anew', () => {
	expect(getPostVersionsKey(URI, 'cid-b')).not.toEqual(getPostVersionsKey(URI, 'cid-c'));
	expect(getPostVersionsKey(URI, 'cid-b')).toEqual(getPostVersionsKey(URI, 'cid-b'));
});

it("doesn't change the post that's already loaded", async () => {
	const post = mergePost(UID, {
		...view('cid-b', 'hello world', { editedAt: '2026-12-17T10:03:00.000Z', likeCount: 5 }),
		viewer: { like: `at://${UID}/app.bsky.feed.like/3l` },
	} as any);

	server.reply = {
		ok: true,
		data: {
			uri: URI,
			versions: [view('cid-b', 'hello world'), view('cid-a', 'hello wrld', { likeCount: 9 })],
		},
	};

	await load();

	expect(post.record.value.text).toBe('hello world');
	expect(post.cid.value).toBe('cid-b');
	expect(post.likeCount.value).toBe(5);
	expect(post.viewer.like.value).toBe(`at://${UID}/app.bsky.feed.like/3l`);
});

it('says when the post is not found', async () => {
	server.reply = { ok: false, status: 400, data: { error: 'NotFound', message: 'Post not found' } };

	await expect(load()).rejects.toBeInstanceOf(PostVersionsNotFoundError);
});

it('says the same when there are no versions at all', async () => {
	server.reply = { ok: true, data: { uri: URI, versions: [] } };

	await expect(load()).rejects.toBeInstanceOf(PostVersionsNotFoundError);
});

it('passes on other errors', async () => {
	server.reply = { ok: false, status: 500, data: { error: 'InternalServerError' } };

	const error = await load().catch((err) => err);

	expect(error).toBeInstanceOf(ClientResponseError);
	expect(error).not.toBeInstanceOf(PostVersionsNotFoundError);
});
