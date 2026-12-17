import { ok } from '@atcute/client';
import type { Did, ResourceUri } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import { type RawPreference, type SavedFeed, parseSavedFeeds } from '../preferences';

import { fetchFeedBatched } from './get-feed-info';

export type SavedFeedInfo =
	| { type: 'timeline'; name: string }
	| { type: 'feed' | 'list'; uri: string; name: string; avatar: string | undefined; creator: string };

export interface SavedFeedsData {
	pinned: SavedFeedInfo[];
	/** Saved but not pinned, as "saved" covers both */
	unpinned: SavedFeedInfo[];
	/** Feeds and lists that couldn't be loaded */
	failed: number;
}

const MODERATION_LIST = 'app.bsky.graph.defs#modlist';

export const getSavedFeedsKey = (uid: Did) => {
	return ['getSavedFeeds', uid] as const;
};

/** An account's pinned and saved feeds, read from Bluesky each time. */
export const getSavedFeeds = async (ctx: QC<ReturnType<typeof getSavedFeedsKey>>): Promise<SavedFeedsData> => {
	const [, uid] = ctx.queryKey;
	const signal = ctx.signal;

	const { rpc } = await multiagent.connect(uid);

	const { preferences } = await ok(rpc.get('app.bsky.actor.getPreferences', { signal, params: {} }));

	const load = async (item: SavedFeed): Promise<SavedFeedInfo | null> => {
		switch (item.type) {
			case 'timeline': {
				return { type: 'timeline', name: 'Following' };
			}
			case 'feed': {
				const feed = await fetchFeedBatched([uid, item.value]);

				return {
					type: 'feed',
					uri: feed.uri,
					name: feed.displayName,
					avatar: feed.avatar,
					creator: feed.creator.handle,
				};
			}
			case 'list': {
				const { list } = await ok(
					rpc.get('app.bsky.graph.getList', { signal, params: { list: item.value as ResourceUri, limit: 1 } }),
				);

				if (list.purpose === MODERATION_LIST) {
					return null;
				}

				return { type: 'list', uri: list.uri, name: list.name, avatar: list.avatar, creator: list.creator.handle };
			}
		}
	};

	const items = parseSavedFeeds(preferences as RawPreference[]);
	const results = await Promise.allSettled(items.map(load));
	signal.throwIfAborted();

	const data: SavedFeedsData = { pinned: [], unpinned: [], failed: 0 };

	results.forEach((result, idx) => {
		if (result.status === 'rejected') {
			data.failed++;
		} else if (result.value !== null) {
			(items[idx].pinned ? data.pinned : data.unpinned).push(result.value);
		}
	});

	return data;
};
