import { ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import { mergeProfile } from '../stores/profiles';

export const getActivitySubscriptionsKey = (uid: Did, limit = 25) => {
	return ['getActivitySubscriptions', uid, limit] as const;
};
export const getActivitySubscriptions = async (
	ctx: QC<ReturnType<typeof getActivitySubscriptionsKey>, string | undefined>,
) => {
	const [, uid, limit] = ctx.queryKey;

	const agent = await multiagent.connect(uid);

	const data = await ok(
		agent.rpc.get('app.bsky.notification.listActivitySubscriptions', {
			signal: ctx.signal,
			params: {
				limit: limit,
				cursor: ctx.pageParam,
			},
		}),
	);

	return {
		cursor: data.cursor,
		profiles: data.subscriptions.map((profile) => mergeProfile(uid, profile)),
	};
};
