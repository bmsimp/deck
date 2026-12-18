import type { AppBskyEmbedRecord, AppBskyFeedDefs, AppBskyGraphDefs } from '@atcute/bluesky';

import { renderListPurpose } from '~/api/display';
import { getCollectionId, getRepoId } from '~/api/utils/misc';

// Text shown by record embeds, from the resolution of bmsimp/deck#132 (variant D).

const KINDS: Record<string, string> = {
	'app.bsky.feed.post': 'post',
	'app.bsky.feed.generator': 'feed',
	'app.bsky.graph.list': 'list',
	'app.bsky.graph.starterpack': 'starter pack',
};

/** What a record embed is, by its collection. Without a URI it's a post, as in a thread. */
const kindOf = (uri: string | undefined) => (uri ? (KINDS[getCollectionId(uri)] ?? 'record') : 'post');

/** The label for a record that no longer exists */
export const notFoundLabel = (uri: string | undefined): string => {
	return `This ${kindOf(uri)} was deleted`;
};

/**
 * The label for a quote whose author removed their post from it. `uid` is the
 * column's account: if the quoted post is theirs, they removed it.
 */
export const detachedLabel = (uri: string, uid: string): string => {
	return getRepoId(uri) === uid ? `You removed this quote` : `The author removed this quote`;
};

/** The label for a post hidden by a block, either way round */
export const blockedLabel = (viewer: AppBskyFeedDefs.BlockedAuthor['viewer']): string => {
	return viewer?.blocking ? `Post from an account you blocked` : `Post from an account that blocked you`;
};

/**
 * The line under a quote that itself quotes something: who it quotes, or
 * "a post" when that isn't a post we can see.
 */
export const nestedQuoteLabel = (nested: AppBskyEmbedRecord.View['record']): string => {
	return nested.$type === 'app.bsky.embed.record#viewRecord'
		? `Quoting @${nested.author.handle}`
		: `Quoting a post`;
};

export type RecordLayout = 'wide' | 'compact';

/**
 * A list card's byline. Wide says "List" or "Moderation list", as Bluesky
 * does; compact names the purpose ("Curation list" and so on).
 */
export const listByline = (
	purpose: AppBskyGraphDefs.ListPurpose,
	handle: string,
	layout: RecordLayout,
): string => {
	const kind =
		layout === 'compact'
			? renderListPurpose(purpose)
			: purpose === 'app.bsky.graph.defs#modlist'
				? `Moderation list`
				: `List`;

	return `${kind} by @${handle}`;
};

/** How many people joined a starter pack, once it's 50 or more */
export const starterPackJoined = (count: number | undefined): Record<RecordLayout, string> | undefined => {
	if (count === undefined || count < 50) {
		return;
	}

	const n = count.toLocaleString('en-US');
	return { wide: `${n} people have joined`, compact: `${n} joined` };
};
