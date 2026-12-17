import type { ComAtprotoRepoApplyWrites } from '@atcute/atproto';
import type { AppBskyGraphFollow } from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { $type, Did, ResourceUri } from '@atcute/lexicons';
import * as TID from '@atcute/tid';

import { chunked } from '~/utils/misc';

import { multiagent } from '../globals/agent';
import { type SignalizedProfile, mergeProfile } from '../stores/profiles';
import { getCurrentDate, waitForRatelimit } from '../utils/misc';

const FOLLOW_COLLECTION = 'app.bsky.graph.follow';

/** Either all or none of the follows in a write go through, so this is also how precise the progress is */
const CHUNK_SIZE = 50;

export interface FollowableStarterPack {
	uri: ResourceUri;
	cid: string;
	/** The pack's underlying list */
	list: ResourceUri;
}

const canFollow = ({ uid, did, viewer }: SignalizedProfile) => {
	return (
		did !== uid &&
		!viewer.following.value &&
		!viewer.muted.value &&
		!viewer.mutedByList.value &&
		!viewer.blocking.value &&
		!viewer.blockingByList.value &&
		!viewer.blockedBy.value
	);
};

export const createStarterPackFollower = (uid: Did, pack: FollowableStarterPack) => {
	// Bluesky takes a moment to know about new follows, so what it returns can't be
	// relied on to leave these people out when running it again.
	const followed = new Map<Did, ResourceUri>();

	return {
		/** Goes through the whole pack, and returns the people in it that the account could follow */
		async load(signal?: AbortSignal): Promise<SignalizedProfile[]> {
			const { rpc } = await multiagent.connect(uid);

			const people = new Set<SignalizedProfile>();
			let cursor: string | undefined;

			do {
				const data = await ok(
					rpc.get('app.bsky.graph.getList', {
						signal: signal,
						params: { list: pack.list, limit: 100, cursor: cursor },
					}),
				);

				for (const { subject } of data.items) {
					const profile = mergeProfile(uid, subject);
					const following = profile.viewer.following;

					following.value ||= followed.get(profile.did);
					people.add(profile);
				}

				cursor = data.cursor;
			} while (cursor);

			return [...people].filter(canFollow);
		},

		/**
		 * Follows the people returned by `load`. If it throws, the ones counted by
		 * `onProgress` were followed, and loading again returns the rest.
		 */
		async follow(people: SignalizedProfile[], onProgress?: (followed: number) => void): Promise<void> {
			const { rpc } = await multiagent.connect(uid);

			const chunks = chunked(people.filter(canFollow), CHUNK_SIZE);
			let count = 0;

			for (let i = 0; i < chunks.length; i++) {
				const chunk = chunks[i];
				const date = getCurrentDate();

				const writes = chunk.map((profile): $type.enforce<ComAtprotoRepoApplyWrites.Create> => {
					const record: AppBskyGraphFollow.Main = {
						$type: FOLLOW_COLLECTION,
						createdAt: date,
						subject: profile.did,
						via: { uri: pack.uri, cid: pack.cid },
					};

					return {
						$type: 'com.atproto.repo.applyWrites#create',
						collection: FOLLOW_COLLECTION,
						rkey: TID.now(),
						value: record,
					};
				});

				const response = await rpc.post('com.atproto.repo.applyWrites', {
					input: { repo: uid, writes: writes },
				});

				ok(response);

				for (let j = 0; j < chunk.length; j++) {
					const profile = chunk[j];
					const uri: ResourceUri = `at://${uid}/${FOLLOW_COLLECTION}/${writes[j].rkey!}`;

					followed.set(profile.did, uri);
					profile.viewer.following.value = uri;
					profile.followersCount.value++;
				}

				count += chunk.length;
				onProgress?.(count);

				if (i < chunks.length - 1) {
					await waitForRatelimit(response.headers, CHUNK_SIZE * 3);
				}
			}
		},
	};
};
