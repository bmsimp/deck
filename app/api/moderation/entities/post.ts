import type { AppBskyFeedPost } from '@atcute/bluesky';

import {
	type ModerationCause,
	type ModerationOptions,
	PreferenceWarn,
	TargetContent,
	decideLabelModeration,
	decideMutedKeywordModeration,
} from '..';
import type { SignalizedPost } from '../../stores/posts';
import { unwrapPostEmbedText } from '../../utils/post';
import { decideMutedWordModeration } from '../muted-words';

import { moderateProfile } from './profile';

export const moderatePost = (post: SignalizedPost, opts: ModerationOptions) => {
	return moderatePostVersion(post, post.record.value, opts);
};

/**
 * Moderates one version of a post by its own text, with the labels and author
 * of the post as it's loaded for the account, since a version's own view
 * comes without them.
 */
export const moderatePostVersion = (
	post: SignalizedPost,
	record: AppBskyFeedPost.Main,
	opts: ModerationOptions,
) => {
	const author = post.author;

	const labels = post.labels.value;
	const isFollowing = author.viewer.following.value;

	const accu: ModerationCause[] = [];
	const did = author.did;

	const text = record.text + unwrapPostEmbedText(record.embed);

	decideLabelModeration(accu, TargetContent, labels, did, opts);
	decideMutedKeywordModeration(accu, text, !!isFollowing, PreferenceWarn, opts);
	// The loaded post's embed has the account's view of a quoted post, and an edit can't change embeds anyway
	decideMutedWordModeration(accu, did, { record, embed: post.embed.value, following: !!isFollowing }, opts);

	return accu.concat(moderateProfile(author, opts));
};
