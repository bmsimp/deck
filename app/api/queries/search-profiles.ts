import { ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import { moderateProfileList } from '../moderation/utils';
import { mergeProfile } from '../stores/profiles';

export const searchProfilesKey = (uid: Did, query: string, limit = 30) => {
	return ['searchProfiles', uid, query, limit] as const;
};
export const searchProfiles = async (ctx: QC<ReturnType<typeof searchProfilesKey>, string | undefined>) => {
	const [, uid, query, limit] = ctx.queryKey;

	const agent = await multiagent.connect(uid);

	const data = await ok(
		agent.rpc.get('app.bsky.actor.searchActors', {
			signal: ctx.signal,
			params: {
				q: query,
				limit: limit,
				cursor: ctx.pageParam,
			},
		}),
	);

	const profiles = data.actors;

	return {
		cursor: data.cursor,
		profiles: moderateProfileList(
			profiles.map((profile) => mergeProfile(uid, profile)),
			ctx.meta?.moderation,
		),
	};
};
