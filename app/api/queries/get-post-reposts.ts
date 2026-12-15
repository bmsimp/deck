import { ok } from '@atcute/client';
import type { Did, ResourceUri } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import { moderateProfileList } from '../moderation/utils';
import { mergeProfile } from '../stores/profiles';

export const getPostRepostsKey = (uid: Did, uri: string, limit = 25) => {
	return ['getPostReposts', uid, uri, limit] as const;
};
export const getPostReposts = async (ctx: QC<ReturnType<typeof getPostRepostsKey>, string | undefined>) => {
	const [, uid, uri, limit] = ctx.queryKey;

	const agent = await multiagent.connect(uid);

	const data = await ok(
		agent.rpc.get('app.bsky.feed.getRepostedBy', {
			signal: ctx.signal,
			params: {
				uri: uri as ResourceUri,
				limit: limit,
				cursor: ctx.pageParam,
			},
		}),
	);

	return {
		cursor: data.cursor,
		profiles: moderateProfileList(
			data.repostedBy.map((actor) => mergeProfile(uid, actor)),
			ctx.meta?.moderation,
		),
	};
};
