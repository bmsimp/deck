import { ok } from '@atcute/client';
import type { ActorIdentifier, Did } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import { mergeList } from '../stores/lists';

export const getProfileListsKey = (uid: Did, actor: string, limit: number = 30) => {
	return ['getProfileLists', uid, actor, limit] as const;
};
export const getProfileLists = async (ctx: QC<ReturnType<typeof getProfileListsKey>, string | undefined>) => {
	const [, uid, actor, limit] = ctx.queryKey;

	const agent = await multiagent.connect(uid);

	const data = await ok(
		agent.rpc.get('app.bsky.graph.getLists', {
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
		lists: data.lists.map((list) => mergeList(uid, list)),
	};
};
