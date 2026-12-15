import { ok } from '@atcute/client';
import type { Did, Handle } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import { isDid } from '../utils/misc';

export const getResolvedHandleKey = (uid: Did, actor: string) => {
	return ['getResolvedHandle', uid, actor] as const;
};
export const getResolvedHandle = async (ctx: QC<ReturnType<typeof getResolvedHandleKey>>) => {
	const [, uid, actor] = ctx.queryKey;

	if (isDid(actor)) {
		return { did: actor };
	}

	const agent = await multiagent.connect(uid);

	const data = await ok(
		agent.rpc.get('com.atproto.identity.resolveHandle', {
			signal: ctx.signal,
			params: {
				handle: actor as Handle,
			},
		}),
	);

	return data;
};
