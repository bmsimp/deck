import type { AppBskyFeedDefs, AppBskyFeedPost } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { EQUALS_DEQUAL } from '~/utils/dequal';
import { type Signal, signal } from '~/utils/signals';

import { mergeHiddenReplies } from './hidden-replies';
import { type SignalizedProfile, mergeProfile } from './profiles';

type Post = AppBskyFeedDefs.PostView;
type PostRecord = AppBskyFeedPost.Main;
type PostViewer = AppBskyFeedDefs.ViewerState;

export const posts: Record<string, WeakRef<SignalizedPost>> = {};

const gc = new FinalizationRegistry<string>((id) => {
	const ref = posts[id];

	if (!ref || !ref.deref()) {
		delete posts[id];
	}
});

export class SignalizedPost {
	readonly uid: Did;
	_key?: number;

	readonly uri: Post['uri'];
	readonly cid: Signal<Post['cid']>;
	readonly author: SignalizedProfile;
	readonly record: Signal<PostRecord>;
	readonly editedAt: Signal<Post['editedAt']>;
	/** When the post was first indexed, which an edit doesn't change */
	readonly indexedAt: Post['indexedAt'];
	readonly embed: Signal<Post['embed']>;
	readonly replyCount: Signal<NonNullable<Post['replyCount']>>;
	readonly repostCount: Signal<NonNullable<Post['repostCount']>>;
	readonly quoteCount: Signal<NonNullable<Post['quoteCount']>>;
	readonly likeCount: Signal<NonNullable<Post['likeCount']>>;
	readonly labels: Signal<Post['labels']>;

	readonly threadgate: Signal<Post['threadgate']>;
	readonly viewer: {
		readonly like: Signal<PostViewer['like']>;
		readonly repost: Signal<PostViewer['repost']>;
		readonly bookmarked: Signal<PostViewer['bookmarked']>;
		readonly replyDisabled: Signal<PostViewer['replyDisabled']>;
		readonly threadMuted: Signal<PostViewer['threadMuted']>;
		readonly pinned: Signal<PostViewer['pinned']>;
		/** Never set for the post's author, who can always quote it */
		readonly embeddingDisabled: Signal<PostViewer['embeddingDisabled']>;
	};

	$truncated?: boolean;

	constructor(uid: Did, post: Post, key?: number) {
		this.uid = uid;
		this._key = key;

		this.uri = post.uri;
		this.cid = signal(post.cid);
		this.author = mergeProfile(uid, post.author, key);
		this.record = signal(post.record as PostRecord, EQUALS_DEQUAL);
		this.editedAt = signal(post.editedAt);
		this.indexedAt = post.indexedAt;
		this.embed = signal(post.embed, EQUALS_DEQUAL);
		this.replyCount = signal(post.replyCount ?? 0);
		this.repostCount = signal(post.repostCount ?? 0);
		this.quoteCount = signal(post.quoteCount ?? 0);
		this.likeCount = signal(post.likeCount ?? 0);
		this.labels = signal(post.labels, EQUALS_DEQUAL);

		this.threadgate = signal(post.threadgate, EQUALS_DEQUAL);
		this.viewer = {
			like: signal(post.viewer?.like),
			repost: signal(post.viewer?.repost),
			bookmarked: signal(post.viewer?.bookmarked),
			replyDisabled: signal(post.viewer?.replyDisabled),
			threadMuted: signal(post.viewer?.threadMuted),
			pinned: signal(post.viewer?.pinned),
			embeddingDisabled: signal(post.viewer?.embeddingDisabled),
		};
	}
}

export const createPostId = (uid: Did, uri: string) => {
	return uid + '|' + uri;
};

export const getCachedPost = (uid: Did, uri: string) => {
	const id = createPostId(uid, uri);
	const ref = posts[id];

	return ref?.deref();
};

export const removeCachedPost = (uid: Did, uri: string) => {
	const id = createPostId(uid, uri);

	const ref = posts[id];
	const val = ref?.deref();

	if (val) {
		gc.unregister(val);
		delete posts[id];
	}
};

export const mergePost = (uid: Did, post: Post, key?: number) => {
	let id = createPostId(uid, post.uri);

	let ref: WeakRef<SignalizedPost> | undefined = posts[id];
	let val: SignalizedPost;

	if (!ref || !(val = ref.deref()!)) {
		val = new SignalizedPost(uid, post, key);
		posts[id] = new WeakRef(val);

		gc.register(val, id);
	} else if (!key || val._key !== key) {
		val._key = key;

		// An edit keeps the URI but changes the CID, so the record can only differ when the CID does.
		if (val.cid.peek() !== post.cid) {
			val.cid.value = post.cid;
			val.record.value = post.record as PostRecord;
		}

		mergeProfile(uid, post.author, key);

		val.editedAt.value = post.editedAt;
		val.embed.value = post.embed;
		val.replyCount.value = post.replyCount ?? 0;
		val.repostCount.value = post.repostCount ?? 0;
		val.quoteCount.value = post.quoteCount ?? 0;
		val.likeCount.value = post.likeCount ?? 0;
		val.labels.value = post.labels;

		val.threadgate.value = post.threadgate;
		val.viewer.like.value = post.viewer?.like;
		val.viewer.repost.value = post.viewer?.repost;
		val.viewer.bookmarked.value = post.viewer?.bookmarked;
		val.viewer.replyDisabled.value = post.viewer?.replyDisabled;
		val.viewer.threadMuted.value = post.viewer?.threadMuted;
		val.viewer.pinned.value = post.viewer?.pinned;
		val.viewer.embeddingDisabled.value = post.viewer?.embeddingDisabled;
	}

	if (!(post.record as PostRecord).reply) {
		mergeHiddenReplies(post.uri, post.threadgate);
	}

	return val;
};
