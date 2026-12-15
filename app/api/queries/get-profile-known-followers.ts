import { ok } from '@atcute/client';
import type { ActorIdentifier, Did } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import { moderateProfileList } from '../moderation/utils';
import { getCachedProfile, mergeProfile } from '../stores/profiles';

export const getProfileKnownFollowersKey = (uid: Did, actor: string, limit = 25) => {
	return ['getProfileKnownFollowers', uid, actor, limit] as const;
};
export const getProfileKnownFollowers = async (
	ctx: QC<ReturnType<typeof getProfileKnownFollowersKey>, string | undefined>,
) => {
	const [, uid, actor, limit] = ctx.queryKey;

	const agent = await multiagent.connect(uid);

	const data = await ok(
		agent.rpc.get('app.bsky.graph.getKnownFollowers', {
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
		subject: mergeProfile(uid, data.subject),
		profiles: moderateProfileList(
			data.followers.map((actor) => mergeProfile(uid, actor)),
			ctx.meta?.moderation,
		),
	};
};

export const getInitialProfileKnownFollowers = (key: ReturnType<typeof getProfileKnownFollowersKey>) => {
	const [, uid, actor] = key;

	const profile = getCachedProfile(uid, actor as Did);

	if (profile) {
		return {
			pages: [
				{
					cursor: undefined,
					subject: profile,
					profiles: [],
				},
			],
			pageParams: [undefined],
		};
	}
};
