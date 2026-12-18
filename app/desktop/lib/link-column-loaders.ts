import { getFeedInfo, getFeedInfoKey, getInitialFeedInfo } from '~/api/queries/get-feed-info';
import { getInitialListInfo, getListInfo, getListInfoKey } from '~/api/queries/get-list-info';
import { getInitialProfile, getProfile, getProfileKey } from '~/api/queries/get-profile';
import { getStarterPack, getStarterPackKey } from '~/api/queries/get-starter-pack';

import { queryClient } from '../globals/query';

import type { LinkColumnLoaders } from './link-columns';

/** Loads through the same queries the overlays use, so cached data is reused. */
export const linkColumnLoaders: LinkColumnLoaders = {
	async profile(uid, actor) {
		const key = getProfileKey(uid, actor);
		const profile = await queryClient.fetchQuery({
			queryKey: key,
			queryFn: getProfile,
			initialDataUpdatedAt: 0,
			initialData: () => getInitialProfile(key),
		});

		return { did: profile.did, handle: profile.handle.value };
	},
	async feed(uid, uri) {
		const key = getFeedInfoKey(uid, uri);
		const feed = await queryClient.fetchQuery({
			queryKey: key,
			queryFn: getFeedInfo,
			initialDataUpdatedAt: 0,
			initialData: () => getInitialFeedInfo(key),
		});

		return { uri: feed.uri, name: feed.name.value };
	},
	async list(uid, uri) {
		const key = getListInfoKey(uid, uri);
		const list = await queryClient.fetchQuery({
			queryKey: key,
			queryFn: getListInfo,
			initialDataUpdatedAt: 0,
			initialData: () => getInitialListInfo(key),
		});

		return { uri: list.uri, name: list.name.value };
	},
	async starterPack(uid, uri) {
		const pack = await queryClient.fetchQuery({
			queryKey: getStarterPackKey(uid, uri),
			queryFn: getStarterPack,
		});

		return { name: pack.name, list: pack.list };
	},
};
