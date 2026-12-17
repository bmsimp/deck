import type { AppBskyGraphDefs, AppBskyGraphStarterpack } from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { Did, ResourceUri } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import { type SignalizedFeed, mergeFeed } from '../stores/feeds';
import { type SignalizedProfile, mergeProfile } from '../stores/profiles';

type StarterPackView = AppBskyGraphDefs.StarterPackView;
type StarterPackViewBasic = AppBskyGraphDefs.StarterPackViewBasic;

export interface StarterPackSummary {
	uid: Did;
	uri: ResourceUri;
	cid: string;
	creator: SignalizedProfile;
	name: string;
	description: string | undefined;
	descriptionFacets: AppBskyGraphStarterpack.Main['descriptionFacets'];
	/** Number of people in it. Bluesky doesn't always say. */
	peopleCount: number | undefined;
}

export interface StarterPack extends StarterPackSummary {
	/** The underlying list with the pack's people, can be missing */
	list: ResourceUri | undefined;
	feeds: SignalizedFeed[];
}

export const createStarterPackSummary = (
	uid: Did,
	view: StarterPackView | StarterPackViewBasic,
): StarterPackSummary => {
	const record = view.record as AppBskyGraphStarterpack.Main;

	return {
		uid: uid,
		uri: view.uri,
		cid: view.cid,
		creator: mergeProfile(uid, view.creator),
		name: record.name,
		description: record.description,
		descriptionFacets: record.descriptionFacets,
		peopleCount:
			'listItemCount' in view ? view.listItemCount : 'list' in view ? view.list?.listItemCount : undefined,
	};
};

export const getStarterPackKey = (uid: Did, uri: string) => {
	return ['getStarterPack', uid, uri] as const;
};
export const getStarterPack = async (ctx: QC<ReturnType<typeof getStarterPackKey>>): Promise<StarterPack> => {
	const [, uid, uri] = ctx.queryKey;

	const agent = await multiagent.connect(uid);

	const { starterPack: view } = await ok(
		agent.rpc.get('app.bsky.graph.getStarterPack', {
			signal: ctx.signal,
			params: {
				starterPack: uri as ResourceUri,
			},
		}),
	);

	return {
		...createStarterPackSummary(uid, view),
		list: view.list?.uri,
		feeds: (view.feeds ?? []).map((feed) => mergeFeed(uid, feed)),
	};
};
