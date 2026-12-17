import { createSignal } from 'solid-js';

import { ok } from '@atcute/client';
import type { Did, ResourceUri } from '@atcute/lexicons';
import type { AtprotoAudience } from '@atcute/lexicons/syntax';

import { multiagent } from '../globals/agent';

/** A post that a feed has shown to an account */
export interface FeedFeedbackTarget {
	uid: Did;
	/** URI of the feed */
	feed: string;
	/** DID of the service that runs the feed, not of the account that made it */
	service: string;
	/** URI of the post */
	post: string;
	feedContext: string | undefined;
	reqId: string | undefined;
}

export type FeedFeedbackKind = 'more' | 'less';
export type FeedFeedbackStatus = FeedFeedbackKind | 'failed';
export type FeedFeedbackResult = 'sent' | 'failed' | 'not-permitted';

type TargetId = Pick<FeedFeedbackTarget, 'uid' | 'feed' | 'post'>;

const EVENTS = {
	more: 'app.bsky.feed.defs#requestMore',
	less: 'app.bsky.feed.defs#requestLess',
} as const;

// Feeds don't tell us what feedback they've received, so keep track of it here
const [track, trigger] = createSignal(undefined, { equals: false });
const statuses = new Map<string, FeedFeedbackStatus>();
const latestRequests = new Map<string, symbol>();

const getKey = ({ uid, feed, post }: TargetId) => `${uid}|${feed}|${post}`;

const setStatus = (key: string, status: FeedFeedbackStatus | undefined) => {
	if (status) {
		statuses.set(key, status);
	} else {
		statuses.delete(key);
	}

	trigger();
};

export const getFeedFeedbackStatus = (target: TargetId): FeedFeedbackStatus | undefined => {
	track();
	return statuses.get(getKey(target));
};

/** Whether the account asked to see less like this post, which hides it from that feed. */
export const isHiddenByFeedback = (target: TargetId): boolean => {
	return getFeedFeedbackStatus(target) === 'less';
};

/** Asks a feed to show more or less posts like this one. Never throws. */
export const sendFeedFeedback = async (
	target: FeedFeedbackTarget,
	kind: FeedFeedbackKind,
): Promise<FeedFeedbackResult> => {
	const key = getKey(target);
	const request = Symbol();

	const finish = (status: FeedFeedbackStatus | undefined) => {
		// Only the last thing that was asked for matters, whichever is answered first
		if (latestRequests.get(key) === request) {
			latestRequests.delete(key);
			setStatus(key, status);
		}
	};

	latestRequests.set(key, request);
	setStatus(key, kind === 'less' ? 'less' : undefined);

	try {
		const agent = await multiagent.connect(target.uid);

		if (!agent.canSendFeedFeedback()) {
			finish(undefined);
			return 'not-permitted';
		}

		// Bluesky's AppView doesn't implement this, it's for the feed's own service
		const rpc = agent.rpc.clone({ proxy: `${target.service}#bsky_fg` as AtprotoAudience });

		await ok(
			rpc.post('app.bsky.feed.sendInteractions', {
				as: null,
				input: {
					feed: target.feed as ResourceUri,
					interactions: [
						{
							item: target.post as ResourceUri,
							event: EVENTS[kind],
							feedContext: target.feedContext,
							reqId: target.reqId,
						},
					],
				},
			}),
		);

		finish(kind);
		return 'sent';
	} catch {
		finish('failed');
		return 'failed';
	}
};
