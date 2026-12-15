import { ok } from '@atcute/client';
import type { Did, ResourceUri } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import { getCachedList, mergeList } from '../stores/lists';

export const getListInfoKey = (uid: Did, uri: string) => {
	return ['getListInfo', uid, uri] as const;
};
export const getListInfo = async (ctx: QC<ReturnType<typeof getListInfoKey>>) => {
	const [, uid, uri] = ctx.queryKey;

	const agent = await multiagent.connect(uid);

	const data = await ok(
		agent.rpc.get('app.bsky.graph.getList', {
			signal: ctx.signal,
			params: {
				list: uri as ResourceUri,
				limit: 1,
			},
		}),
	);

	return mergeList(uid, data.list);
};

export const getInitialListInfo = (key: ReturnType<typeof getListInfoKey>) => {
	const [, uid, uri] = key;

	const list = getCachedList(uid, uri);

	return list;
};
