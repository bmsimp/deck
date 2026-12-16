import type { AppBskyActorProfile } from '@atcute/bluesky';
import { ClientResponseError, ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';

import { multiagent } from '../globals/agent';

export const upsertProfile = async (
	uid: Did,
	/** Return `undefined` to leave the record as it is. */
	updater: (existing: AppBskyActorProfile.Main | undefined) => AppBskyActorProfile.Main | undefined,
) => {
	const agent = await multiagent.connect(uid);

	const existing = await ok(
		agent.rpc.get('com.atproto.repo.getRecord', {
			params: {
				repo: uid,
				collection: 'app.bsky.actor.profile',
				rkey: 'self',
			},
		}),
	).catch((err) => {
		if (err instanceof ClientResponseError) {
			if (err.error === 'InvalidRequest') {
				return undefined;
			}
		}

		return Promise.reject(err);
	});

	const updated = updater(existing?.value as AppBskyActorProfile.Main | undefined);
	if (updated === undefined) {
		return;
	}

	await ok(
		agent.rpc.post('com.atproto.repo.putRecord', {
			input: {
				repo: uid,
				collection: 'app.bsky.actor.profile',
				rkey: 'self',
				record: updated,
				swapRecord: existing?.cid,
			},
		}),
	);
};
