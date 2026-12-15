import type { AppBskyActorDefs } from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { ActorIdentifier, Did } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import { type SignalizedProfile, getCachedProfile, mergeProfile } from '../stores/profiles';
import { createBatchedFetch } from '../utils/batch-fetch';

type ProfileData = AppBskyActorDefs.ProfileViewDetailed;
type Query = [uid: Did, actor: string];

export const fetchProfileBatched = createBatchedFetch<Query, string, ProfileData>({
	limit: 25,
	timeout: 0,
	key: (query) => query[0],
	idFromQuery: (query) => query[1],
	idFromData: (data) => data.did,
	fetch: async (queries) => {
		const uid = queries[0][0];
		const actors = queries.map((query) => query[1]);

		const agent = await multiagent.connect(uid);

		const data = await ok(
			agent.rpc.get('app.bsky.actor.getProfiles', {
				params: {
					actors: actors as ActorIdentifier[],
				},
			}),
		);

		const profiles = data.profiles;
		return profiles;
	},
});

export const getProfileKey = (uid: Did, actor: string) => {
	return ['getProfile', uid, actor] as const;
};
export const getProfile = async (ctx: QC<ReturnType<typeof getProfileKey>>) => {
	const [, uid, actor] = ctx.queryKey;

	let data: ProfileData;

	if (ctx.meta?.batched) {
		data = await fetchProfileBatched([uid, actor]);
		ctx.signal.throwIfAborted();
	} else {
		const agent = await multiagent.connect(uid);

		data = await ok(
			agent.rpc.get('app.bsky.actor.getProfile', {
				signal: ctx.signal,
				params: {
					actor: actor as ActorIdentifier,
				},
			}),
		);
	}

	const profile = mergeProfile(uid, data);

	if (data.did === uid) {
		const $accounts = multiagent.accounts;
		const account = $accounts.find((acc) => acc.did === uid);

		if (account) {
			const profile = account.profile;

			if (!profile || profile.indexedAt !== data.indexedAt /* || profile.handle !== data.handle */) {
				account.profile = {
					displayName: data.displayName,
					// handle: data.handle,
					avatar: data.avatar,
					indexedAt: data.indexedAt,
				};
			}
		}
	}

	return profile;
};

export const getInitialProfile = (key: ReturnType<typeof getProfileKey>): SignalizedProfile | undefined => {
	const [, uid, actor] = key;

	const profile = getCachedProfile(uid, actor as Did);

	return profile;
};
