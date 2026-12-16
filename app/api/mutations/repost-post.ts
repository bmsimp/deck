import type { ComAtprotoRepoStrongRef } from '@atcute/atproto';
import type { AppBskyFeedRepost } from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { ResourceUri } from '@atcute/lexicons';

import { multiagent } from '../globals/agent';
import type { SignalizedPost } from '../stores/posts';
import { getCurrentDate, getRecordId } from '../utils/misc';
import { createToggleMutation } from '../utils/toggle-mutation';

const repostRecordType = 'app.bsky.feed.repost';

const createPostRepostMutation = (post: SignalizedPost) => {
	return createToggleMutation({
		initialState: () => post.viewer.repost.value,
		mutate: async (prevFollowingUri, shouldFollow, via: ComAtprotoRepoStrongRef.Main | undefined) => {
			const uid = post.uid;
			const agent = await multiagent.connect(uid);

			if (shouldFollow) {
				const record: AppBskyFeedRepost.Main = {
					$type: 'app.bsky.feed.repost',
					createdAt: getCurrentDate(),
					subject: {
						uri: post.uri,
						cid: post.cid.value,
					},
					via,
				};

				const data = await ok(
					agent.rpc.post('com.atproto.repo.createRecord', {
						input: {
							repo: uid,
							collection: repostRecordType,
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
								collection: repostRecordType,
								rkey: getRecordId(prevFollowingUri),
							},
						}),
					);
				}

				return undefined;
			}
		},
		finalize: (repostUri) => {
			post.viewer.repost.value = repostUri;
		},
	});
};

const mutations = new WeakMap<SignalizedPost, ReturnType<typeof createPostRepostMutation>>();

/**
 * @param via Repost the post was seen through, set as the record's `via`
 */
export const updatePostRepost = (
	post: SignalizedPost,
	repost: boolean,
	via?: ComAtprotoRepoStrongRef.Main,
) => {
	let mutate = mutations.get(post);
	if (!mutate) {
		mutations.set(post, (mutate = createPostRepostMutation(post)));
	}

	const promise = mutate(repost, via);
	const repostUri = post.viewer.repost;

	if (!!repostUri.value !== repost) {
		post.repostCount.value += repostUri.value ? -1 : 1;
		repostUri.value = repost ? ('pending' as ResourceUri) : undefined;
	}

	return promise;
};
