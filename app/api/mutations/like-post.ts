import type { ComAtprotoRepoStrongRef } from '@atcute/atproto';
import type { AppBskyFeedLike } from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { ResourceUri } from '@atcute/lexicons';

import { multiagent } from '../globals/agent';
import type { SignalizedPost } from '../stores/posts';
import { getCurrentDate, getRecordId } from '../utils/misc';
import { createToggleMutation } from '../utils/toggle-mutation';

const likeRecordType = 'app.bsky.feed.like';

interface MutationContext {
	/** Repost the post was seen through, set as the record's `via` */
	via?: ComAtprotoRepoStrongRef.Main;
}

const createPostLikeMutation = (post: SignalizedPost, ctx: MutationContext) => {
	return createToggleMutation({
		initialState: () => post.viewer.like.value,
		mutate: async (prevFollowingUri, shouldFollow) => {
			const uid = post.uid;
			const agent = await multiagent.connect(uid);

			if (shouldFollow) {
				const record: AppBskyFeedLike.Main = {
					$type: 'app.bsky.feed.like',
					createdAt: getCurrentDate(),
					subject: {
						uri: post.uri,
						cid: post.cid.value,
					},
					via: ctx.via,
				};

				const data = await ok(
					agent.rpc.post('com.atproto.repo.createRecord', {
						input: {
							repo: uid,
							collection: likeRecordType,
							record: record,
						},
					}),
				);

				return data.uri;
			} else {
				if (prevFollowingUri) {
					await ok(
						agent.rpc.post('com.atproto.repo.deleteRecord', {
							input: {
								repo: uid,
								collection: likeRecordType,
								rkey: getRecordId(prevFollowingUri),
							},
						}),
					);
				}

				return undefined;
			}
		},
		finalize: (likeUri) => {
			post.viewer.like.value = likeUri;
		},
	});
};

const mutations = new WeakMap<
	SignalizedPost,
	{ mutate: ReturnType<typeof createPostLikeMutation>; ctx: MutationContext }
>();

export const updatePostLike = (post: SignalizedPost, like: boolean, via?: ComAtprotoRepoStrongRef.Main) => {
	let entry = mutations.get(post);
	if (!entry) {
		const ctx: MutationContext = {};
		mutations.set(post, (entry = { mutate: createPostLikeMutation(post, ctx), ctx }));
	}

	entry.ctx.via = via;

	const promise = entry.mutate(like);
	const likeUri = post.viewer.like;

	if (!!likeUri.value !== like) {
		post.likeCount.value += likeUri.value ? -1 : 1;
		likeUri.value = like ? ('pending' as ResourceUri) : undefined;
	}

	return promise;
};
