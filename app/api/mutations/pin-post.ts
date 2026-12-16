import { type SignalizedPost, posts } from '../stores/posts';

import { withPinnedPost } from './pin-post-record';
import { upsertProfile } from './upsert-profile';

/**
 * Pins the post to its author's profile, or unpins it. The post must belong to
 * the account it was loaded with (`post.uid`).
 */
export const updatePostPin = async (post: SignalizedPost, pin: boolean) => {
	const uid = post.uid;
	const uri = post.uri;

	await upsertProfile(uid, (record) => {
		// Don't clear another post's pin if this one was already unpinned elsewhere.
		if (!pin && record?.pinnedPost?.uri !== uri) {
			return withPinnedPost(record, record?.pinnedPost);
		}

		return withPinnedPost(record, pin ? { uri, cid: post.cid.value } : undefined);
	});

	// Only one post can be pinned, so clear the flag on whatever we had cached.
	if (pin) {
		for (const ref of Object.values(posts)) {
			const cached = ref.deref();

			if (cached && cached.uid === uid && cached !== post) {
				cached.viewer.pinned.value = false;
			}
		}
	}

	post.viewer.pinned.value = pin;
};
