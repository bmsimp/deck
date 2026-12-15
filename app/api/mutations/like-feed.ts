import type { AppBskyFeedLike } from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { ResourceUri } from '@atcute/lexicons';

import { multiagent } from '../globals/agent';
import type { SignalizedFeed } from '../stores/feeds';
import { getCurrentDate, getRecordId } from '../utils/misc';
import { createToggleMutation } from '../utils/toggle-mutation';

const likeRecordType = 'app.bsky.feed.like';

const createFeedLikeMutation = (feed: SignalizedFeed) => {
	return createToggleMutation({
		initialState: () => feed.viewer.like.value,
		mutate: async (prevFollowingUri, shouldFollow) => {
			const uid = feed.uid;
			const agent = await multiagent.connect(uid);

			if (shouldFollow) {
				const record: AppBskyFeedLike.Main = {
					$type: 'app.bsky.feed.like',
					createdAt: getCurrentDate(),
					subject: {
						uri: feed.uri as ResourceUri,
						cid: feed.cid.value,
					},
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
			feed.viewer.like.value = likeUri;
		},
	});
};

const mutations = new WeakMap<SignalizedFeed, ReturnType<typeof createFeedLikeMutation>>();

export const updateFeedLike = (feed: SignalizedFeed, like: boolean) => {
	let mutate = mutations.get(feed);
	if (!mutate) {
		mutations.set(feed, (mutate = createFeedLikeMutation(feed)));
	}

	const promise = mutate(like);
	const likeUri = feed.viewer.like;

	if (!!likeUri.value !== like) {
		feed.likeCount.value += likeUri.value ? -1 : 1;
		likeUri.value = like ? ('pending' as ResourceUri) : undefined;
	}

	return promise;
};
