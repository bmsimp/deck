import { ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';

import { createStarterPackSummary } from './get-starter-pack';

export const searchStarterPacksKey = (uid: Did, query: string, limit = 30) => {
	return ['searchStarterPacks', uid, query, limit] as const;
};
export const searchStarterPacks = async (
	ctx: QC<ReturnType<typeof searchStarterPacksKey>, string | undefined>,
) => {
	const [, uid, query, limit] = ctx.queryKey;

	const agent = await multiagent.connect(uid);

	const data = await ok(
		agent.rpc.get('app.bsky.graph.searchStarterPacksV2', {
			signal: ctx.signal,
			params: {
				q: query,
				limit: limit,
				cursor: ctx.pageParam,
			},
		}),
	);

	return {
		cursor: data.cursor,
		starterPacks: data.starterPacks.map((view) => ({
			...createStarterPackSummary(uid, view),
			peopleCount: view.list?.listItemCount,
		})),
	};
};
