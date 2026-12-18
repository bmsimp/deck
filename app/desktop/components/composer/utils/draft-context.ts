import type { Did } from '@atcute/lexicons';
import { type QueryClient, useQueryClient } from '@mary/solid-query';

import { accountPreferences } from '~/api/globals/preferences';
import { getFeedInfo, getFeedInfoKey } from '~/api/queries/get-feed-info';
import { getListInfo, getListInfoKey } from '~/api/queries/get-list-info';
import { getPost, getPostKey } from '~/api/queries/get-post';
import { getCollectionId } from '~/api/utils/misc';

import { preferences } from '~/desktop/globals/settings';

import type { Signal } from '~/utils/signals';

import { resolveInteractionSettings } from './interaction';
import type { DraftContext } from './save-draft';
import { type ComposerState, getComposerLanguage } from './state';

type InteractionChoices = Pick<ComposerState, 'reply' | 'gate' | 'quotesDisabled'>;

/** Who can interact with the posts, as far as we know the account's defaults. Reactive. */
export const getInteractionSettings = (author: Did | undefined, choices: InteractionChoices) => {
	const defaults = author && accountPreferences.get(author)?.interactionDefaults;
	return resolveInteractionSettings(choices, defaults, preferences.ui.defaultReplyGate);
};

/** Whether the posts depend on the account's defaults. */
export const needsInteractionDefaults = ({ reply, gate, quotesDisabled }: InteractionChoices): boolean => {
	return (!reply && !gate) || quotesDisabled === undefined;
};

/** Loads a record that's embedded in a post. */
export const fetchEmbedRecord = (
	queryClient: QueryClient,
	uid: Did,
	uri: string,
): Promise<{ cid: Signal<string>; uri: string }> => {
	// Fail while offline, instead of waiting for the connection to come back
	const networkMode = 'always';

	switch (getCollectionId(uri)) {
		case 'app.bsky.feed.post':
			return queryClient.fetchQuery({ networkMode, queryKey: getPostKey(uid, uri), queryFn: getPost });
		case 'app.bsky.feed.generator':
			return queryClient.fetchQuery({
				networkMode,
				queryKey: getFeedInfoKey(uid, uri),
				queryFn: getFeedInfo,
			});
		case 'app.bsky.graph.list':
			return queryClient.fetchQuery({
				networkMode,
				queryKey: getListInfoKey(uid, uri),
				queryFn: getListInfo,
			});
	}

	return Promise.reject(new Error(`This kind of embed isn't supported`));
};

export const useDraftContext = (): DraftContext => {
	const queryClient = useQueryClient();

	return {
		resolveSettings: async (uid, choices) => {
			// Defaults that we have from storage, or not at all, can't be relied on
			if (needsInteractionDefaults(choices)) {
				await accountPreferences.ensureRead(uid);
			}

			return getInteractionSettings(uid, choices);
		},
		resolveCid: async (uid, uri) => {
			const record = await fetchEmbedRecord(queryClient, uid, uri);
			return record.cid.peek();
		},
		get defaultLanguages() {
			return getComposerLanguage(preferences);
		},
	};
};
