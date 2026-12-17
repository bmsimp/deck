import type { AppBskyEmbedRecord, AppBskyFeedDefs } from '@atcute/bluesky';
import type { $type, ResourceUri } from '@atcute/lexicons';

import { getCollectionId } from './misc';

type ViewEmbed = AppBskyFeedDefs.PostView['embed'];

export interface QuotedPost {
	uri: ResourceUri;
	/** Whether its author has detached it from the quote */
	detached: boolean;
}

export const getQuotedPost = (embed: ViewEmbed): QuotedPost | undefined => {
	let view: AppBskyEmbedRecord.View['record'] | undefined;

	if (embed?.$type === 'app.bsky.embed.record#view') {
		view = embed.record;
	} else if (embed?.$type === 'app.bsky.embed.recordWithMedia#view') {
		view = embed.record.record;
	}

	if (
		(view?.$type === 'app.bsky.embed.record#viewRecord' ||
			view?.$type === 'app.bsky.embed.record#viewDetached') &&
		getCollectionId(view.uri) === 'app.bsky.feed.post'
	) {
		return { uri: view.uri, detached: view.$type === 'app.bsky.embed.record#viewDetached' };
	}
};

/** What the server will return for the quote once it's been detached. */
export const toDetachedEmbed = (embed: ViewEmbed, uri: ResourceUri): ViewEmbed => {
	const record: $type.enforce<AppBskyEmbedRecord.ViewDetached> = {
		$type: 'app.bsky.embed.record#viewDetached',
		uri: uri,
		detached: true,
	};

	if (embed?.$type === 'app.bsky.embed.record#view') {
		return { ...embed, record: record };
	}
	if (embed?.$type === 'app.bsky.embed.recordWithMedia#view') {
		return { ...embed, record: { ...embed.record, record: record } };
	}

	return embed;
};
