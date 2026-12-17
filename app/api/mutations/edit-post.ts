import { batch, createSignal, onCleanup } from 'solid-js';

import type { AppBskyFeedDefs, AppBskyFeedPost } from '@atcute/bluesky';
import { ClientResponseError, ok } from '@atcute/client';

import { multiagent } from '../globals/agent';
import { type SignalizedPost, mergePost, posts } from '../stores/posts';
import { getRecordId } from '../utils/misc';
import { type PostEdit, applyPostEdit, describeEditProblem, getEditTimeLeft } from '../utils/post-edit';

import { isRecordMissing } from './update-gates';

type PostRecord = AppBskyFeedPost.Main;
type PostView = AppBskyFeedDefs.PostView;

/** The post was changed or deleted somewhere else after it was loaded. */
export class PostChangedError extends Error {
	name = 'PostChangedError';
	message = `This post was changed somewhere else. Close this and try again.`;
}

/** Bluesky didn't show the edit in time, which means that it didn't accept it. */
export class EditNotAcceptedError extends Error {
	name = 'EditNotAcceptedError';
	message = `Bluesky didn't accept the edit, so the post still shows its earlier text.`;
}

/** Posts whose edit Bluesky didn't accept, which can't be tried again this session */
const rejected = new Set<string>();

export const isEditRejected = (uri: string): boolean => {
	return rejected.has(uri);
};

/**
 * How long is left to edit a post, ticking every second. Zero once it can't be
 * edited: the window has closed, it was edited, or Bluesky didn't accept an edit.
 */
export const createEditTimeLeft = (post: SignalizedPost): (() => number) => {
	const [now, setNow] = createSignal(Date.now());

	const timer = setInterval(() => setNow(Date.now()), 1_000);
	onCleanup(() => clearInterval(timer));

	return () => {
		const left = getEditTimeLeft({ indexedAt: post.indexedAt, editedAt: post.editedAt.value }, now());
		return left > 0 && !rejected.has(post.uri) ? left : 0;
	};
};

export interface EditPostOptions {
	/** How long to wait between checks that Bluesky shows the edit */
	interval?: number;
	/** How long to keep checking */
	timeout?: number;
}

/** Puts the edited version in every account's copy of the post. */
const updateCachedPosts = (view: PostView) => {
	batch(() => {
		for (const ref of Object.values(posts)) {
			const post = ref.deref();

			if (post?.uri === view.uri && post.cid.peek() !== view.cid) {
				post.cid.value = view.cid;
				post.record.value = view.record as PostRecord;
				post.editedAt.value = view.editedAt;
				post.embed.value = view.embed;
				post.labels.value = view.labels;
			}
		}
	});
};

/**
 * Edits a post, as the account that loaded it, which has to be its author.
 * Resolves once Bluesky shows the new version, which is then in every column.
 */
export const editPost = async (post: SignalizedPost, edit: PostEdit, options: EditPostOptions = {}) => {
	const { interval = 1_000, timeout = 15_000 } = options;

	const uid = post.uid;
	const rkey = getRecordId(post.uri);
	const { rpc } = await multiagent.connect(uid);

	let current;
	try {
		current = await ok(
			rpc.get('com.atproto.repo.getRecord', {
				params: { repo: uid, collection: 'app.bsky.feed.post', rkey },
			}),
		);
	} catch (err) {
		if (isRecordMissing(err)) {
			throw new PostChangedError();
		}

		throw err;
	}

	if (current.cid !== post.cid.peek()) {
		throw new PostChangedError();
	}

	const result = applyPostEdit(current.value as unknown as PostRecord, edit);
	if (!result.ok) {
		throw new Error(describeEditProblem(result.problem) ?? `Nothing has changed.`);
	}

	let cid: string;
	try {
		const data = await ok(
			rpc.post('com.atproto.repo.putRecord', {
				input: {
					repo: uid,
					collection: 'app.bsky.feed.post',
					rkey,
					record: result.record as unknown as Record<string, unknown>,
					swapRecord: current.cid,
				},
			}),
		);

		cid = data.cid;
	} catch (err) {
		if (err instanceof ClientResponseError && err.error === 'InvalidSwap') {
			throw new PostChangedError();
		}

		throw err;
	}

	// The server takes any record, but Bluesky ignores an edit it doesn't allow,
	// so the edit has only worked once Bluesky shows it.
	const deadline = Date.now() + timeout;

	do {
		await new Promise((resolve) => setTimeout(resolve, interval));

		try {
			const data = await ok(rpc.get('app.bsky.feed.getPosts', { params: { uris: [post.uri] } }));
			const view = data.posts[0];

			if (view?.cid === cid) {
				mergePost(uid, view);
				updateCachedPosts(view);
				return;
			}
		} catch {
			// Try again until the time is up
		}
	} while (Date.now() < deadline);

	rejected.add(post.uri);
	throw new EditNotAcceptedError();
};
