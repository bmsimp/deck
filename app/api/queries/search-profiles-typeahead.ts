import { ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import { moderateProfileList } from '../moderation/utils';
import { mergeProfile } from '../stores/profiles';

export const searchProfilesTypeaheadKey = (uid: Did, query: string, limit = 30) => {
	return ['searchProfilesTypeahead', uid, query, limit] as const;
};
export const searchProfilesTypeahead = async (ctx: QC<ReturnType<typeof searchProfilesTypeaheadKey>>) => {
	const [, uid, query, limit] = ctx.queryKey;

	if (query === '' || query.includes(':') || query.includes('"')) {
		return [];
	}

	const agent = await multiagent.connect(uid);

	const data = await ok(
		agent.rpc.get('app.bsky.actor.searchActorsTypeahead', {
			signal: ctx.signal,
			params: {
				q: query,
				limit: limit,
			},
		}),
	);

	return moderateProfileList(
		data.actors.map((actor) => mergeProfile(uid, actor)),
		ctx.meta?.moderation,
	);
};
