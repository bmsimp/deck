import { ok } from '@atcute/client';
import type { ActorIdentifier, Did } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import { mergeFeed } from '../stores/feeds';

export const getProfileFeedsKey = (uid: Did, actor: string, limit: number = 30) => {
	return ['getProfileFeeds', uid, actor, limit] as const;
};
export const getProfileFeeds = async (ctx: QC<ReturnType<typeof getProfileFeedsKey>, string | undefined>) => {
	const [, uid, actor, limit] = ctx.queryKey;

	const agent = await multiagent.connect(uid);

	const data = await ok(
		agent.rpc.get('app.bsky.feed.getActorFeeds', {
			signal: ctx.signal,
			params: {
				actor: actor as ActorIdentifier,
				limit: limit,
				cursor: ctx.pageParam,
			},
		}),
	);

	return {
		cursor: data.cursor,
		feeds: data.feeds.map((feed) => mergeFeed(uid, feed)),
	};
};
