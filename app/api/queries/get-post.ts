import type { AppBskyFeedDefs } from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { Did, ResourceUri } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import { type SignalizedPost, getCachedPost, mergePost } from '../stores/posts';
import { createBatchedFetch } from '../utils/batch-fetch';

type Post = AppBskyFeedDefs.PostView;
type Query = [uid: Did, uri: string];

export const fetchPost = createBatchedFetch<Query, string, Post>({
	limit: 25,
	timeout: 0,
	key: (query) => query[0],
	idFromQuery: (query) => query[1],
	idFromData: (data) => data.uri,
	fetch: async (queries) => {
		const uid = queries[0][0];
		const uris = queries.map((query) => query[1]);

		const agent = await multiagent.connect(uid);

		const data = await ok(
			agent.rpc.get('app.bsky.feed.getPosts', {
				params: {
					uris: uris as ResourceUri[],
				},
			}),
		);

		return data.posts;
	},
});

export const getPostKey = (uid: Did, uri: string) => {
	return ['getPost', uid, uri] as const;
};
export const getPost = async (ctx: QC<ReturnType<typeof getPostKey>>) => {
	const [, uid, uri] = ctx.queryKey;

	const post = await fetchPost([uid, uri]);
	ctx.signal.throwIfAborted();

	return mergePost(uid, post);
};

export const getInitialPost = (key: ReturnType<typeof getPostKey>): SignalizedPost | undefined => {
	const [, uid, uri] = key;

	const post = getCachedPost(uid, uri);

	return post;
};
