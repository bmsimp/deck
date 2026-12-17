import { batch } from 'solid-js';

import type { AppBskyFeedPostgate, AppBskyFeedThreadgate } from '@atcute/bluesky';
import { ClientResponseError, ok } from '@atcute/client';
import type { Did, ResourceUri } from '@atcute/lexicons';

import { createLocalRunner } from '../classes/account-preferences';
import { multiagent } from '../globals/agent';
import {
	type GateEdit,
	type InteractionSettings,
	areQuotesDisabled,
	parseGateRules,
	setHiddenReply,
	setQuoteDetached,
	setQuotesDisabled,
	setReplyRules,
} from '../interaction-settings';
import { overrideHiddenReply } from '../stores/hidden-replies';
import { type SignalizedPost, posts } from '../stores/posts';
import { getRecordId } from '../utils/misc';
import { getQuotedPost, toDetachedEmbed } from '../utils/quote';

interface GateRecords {
	'app.bsky.feed.threadgate': AppBskyFeedThreadgate.Main;
	'app.bsky.feed.postgate': AppBskyFeedPostgate.Main;
}

type GateCollection = keyof GateRecords;

const MAX_ATTEMPTS = 3;

// Each edit changes part of a record, so edits to the same one have to take turns.
const runExclusive = createLocalRunner();

export const isRecordMissing = (err: unknown): boolean => {
	return (
		err instanceof ClientResponseError &&
		(err.error === 'RecordNotFound' ||
			// Servers that don't have an error name for it
			(err.error === 'InvalidRequest' && /could not locate record/i.test(err.message)))
	);
};

/** Gates have the same record key as the post they're for. */
const readGate = async <C extends GateCollection>(uid: Did, collection: C, post: ResourceUri) => {
	const { rpc } = await multiagent.connect(uid);

	try {
		const data = await ok(
			rpc.get('com.atproto.repo.getRecord', {
				params: { repo: uid, collection: collection, rkey: getRecordId(post) },
			}),
		);

		return { cid: data.cid, value: data.value as unknown as GateRecords[C] };
	} catch (err) {
		if (isRecordMissing(err)) {
			return undefined;
		}

		throw err;
	}
};

/** Resolves to the record as it is on the server afterwards. */
const editGate = <C extends GateCollection>(
	uid: Did,
	collection: C,
	post: ResourceUri,
	edit: GateEdit<GateRecords[C]>,
): Promise<GateRecords[C] | undefined> => {
	return runExclusive(`${collection}:${post}`, async () => {
		const { rpc } = await multiagent.connect(uid);

		for (let attempt = 1; ; attempt++) {
			const existing = await readGate(uid, collection, post);
			const next = edit(existing?.value, post);

			if (!next) {
				return existing?.value;
			}

			try {
				await ok(
					rpc.post('com.atproto.repo.putRecord', {
						input: {
							repo: uid,
							collection: collection,
							rkey: getRecordId(post),
							record: next as unknown as Record<string, unknown>,
							// `null` makes sure that there still isn't one
							swapRecord: existing ? existing.cid : null,
						},
					}),
				);

				return next;
			} catch (err) {
				const changed = err instanceof ClientResponseError && err.error === 'InvalidSwap';

				if (!changed || attempt >= MAX_ATTEMPTS) {
					throw err;
				}
			}
		}
	});
};

/** The same post can be cached once for every account. */
const updateCachedPosts = (uri: ResourceUri, update: (post: SignalizedPost) => void) => {
	batch(() => {
		for (const ref of Object.values(posts)) {
			const post = ref.deref();

			if (post?.uri === uri) {
				update(post);
			}
		}
	});
};

/** Whether there can be a limit on who replies, which is only for entire threads. */
export const canLimitReplies = (post: SignalizedPost): boolean => {
	return !post.record.value.reply;
};

/** The post must belong to the account it was loaded with (`post.uid`). */
export const getInteractionSettings = async (post: SignalizedPost): Promise<InteractionSettings> => {
	const [threadgate, postgate] = await Promise.all([
		canLimitReplies(post) ? readGate(post.uid, 'app.bsky.feed.threadgate', post.uri) : undefined,
		readGate(post.uid, 'app.bsky.feed.postgate', post.uri),
	]);

	return {
		gate: parseGateRules(threadgate?.value.allow),
		// Not from `viewer.embeddingDisabled`, authors can always quote themselves
		quotesDisabled: areQuotesDisabled(postgate?.value.embeddingRules),
	};
};

/**
 * The post must belong to the account it was loaded with (`post.uid`). Only pass
 * what was changed, another app may have changed the rest in the meantime.
 */
export const updateInteractionSettings = async (
	post: SignalizedPost,
	{ gate, quotesDisabled }: Partial<InteractionSettings>,
): Promise<void> => {
	const { uid, uri } = post;

	if (gate && canLimitReplies(post)) {
		const record = await editGate(uid, 'app.bsky.feed.threadgate', uri, setReplyRules(gate));

		if (record) {
			const lists = gate.type === 'c' ? gate.lists : [];

			updateCachedPosts(uri, (cached) => {
				const view = cached.threadgate.value;

				cached.threadgate.value = {
					uri: `at://${uid}/app.bsky.feed.threadgate/${getRecordId(uri)}`,
					record: record,
					lists: view?.lists?.filter((list) => lists.includes(list.uri)),
				};
			});
		}
	}

	if (quotesDisabled !== undefined) {
		await editGate(uid, 'app.bsky.feed.postgate', uri, setQuotesDisabled(quotesDisabled));
	}
};

/** The thread must belong to the account that the reply was loaded with (`reply.uid`). */
export const updateReplyHidden = async (reply: SignalizedPost, hidden: boolean): Promise<void> => {
	const root = reply.record.value.reply?.root.uri;
	if (!root) {
		return;
	}

	await editGate(reply.uid, 'app.bsky.feed.threadgate', root, setHiddenReply(reply.uri, hidden));
	overrideHiddenReply(root, reply.uri, hidden);
};

/**
 * The quoted post must belong to the account that the quote was loaded with
 * (`quote.uid`). Reattached quotes have to be loaded again to show the post.
 */
export const updateQuoteDetached = async (quote: SignalizedPost, detached: boolean): Promise<void> => {
	const quoted = getQuotedPost(quote.embed.value);
	if (!quoted) {
		return;
	}

	await editGate(quote.uid, 'app.bsky.feed.postgate', quoted.uri, setQuoteDetached(quote.uri, detached));

	if (detached) {
		updateCachedPosts(quote.uri, (cached) => {
			cached.embed.value = toDetachedEmbed(cached.embed.value, quoted.uri);
		});
	}
};
