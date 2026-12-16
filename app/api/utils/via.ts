import type { ComAtprotoRepoStrongRef } from '@atcute/atproto';
import type { AppBskyFeedDefs } from '@atcute/bluesky';

/**
 * Returns the `via` strongRef for a like/repost record, pointing at the repost
 * the post was seen through. Undefined when the post isn't shown as a repost,
 * or when the appview didn't include the repost record's uri and cid.
 */
export const getRepostVia = (
	reason: AppBskyFeedDefs.FeedViewPost['reason'],
): ComAtprotoRepoStrongRef.Main | undefined => {
	if (reason?.$type === 'app.bsky.feed.defs#reasonRepost' && reason.uri && reason.cid) {
		return { uri: reason.uri, cid: reason.cid };
	}
};
