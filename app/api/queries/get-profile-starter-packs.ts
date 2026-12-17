import { ok } from '@atcute/client';
import type { ActorIdentifier, Did } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';

import { createStarterPackSummary } from './get-starter-pack';

export const getProfileStarterPacksKey = (uid: Did, actor: string, limit: number = 30) => {
	return ['getProfileStarterPacks', uid, actor, limit] as const;
};
export const getProfileStarterPacks = async (
	ctx: QC<ReturnType<typeof getProfileStarterPacksKey>, string | undefined>,
) => {
	const [, uid, actor, limit] = ctx.queryKey;

	const agent = await multiagent.connect(uid);

	const data = await ok(
		agent.rpc.get('app.bsky.graph.getActorStarterPacks', {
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
		starterPacks: data.starterPacks.map((view) => createStarterPackSummary(uid, view)),
	};
};
