import type { AppBskyEmbedRecord, AppBskyFeedPost } from '@atcute/bluesky';

import {
	type ModerationCause,
	type ModerationOptions,
	PreferenceWarn,
	TargetContent,
	decideLabelModeration,
	decideMutedKeywordModeration,
} from '..';
import { unwrapPostEmbedText } from '../../utils/post';
import { decideMutedWordModeration } from '../muted-words';

import { decideBasicProfile } from './basic-profile';

export const decideQuote = (quote: AppBskyEmbedRecord.ViewRecord, opts: ModerationOptions) => {
	const accu: ModerationCause[] = decideBasicProfile(quote.author, opts);

	const author = quote.author;

	const record = quote.value as AppBskyFeedPost.Main;
	const text = record.text + unwrapPostEmbedText(quote.embeds?.[0]);

	decideLabelModeration(accu, TargetContent, quote.labels, author.did, opts);
	decideMutedKeywordModeration(accu, text, !!author.viewer?.following, PreferenceWarn, opts);
	decideMutedWordModeration(
		accu,
		author.did,
		{ record, embed: quote.embeds?.[0], following: !!author.viewer?.following },
		opts,
	);

	return accu;
};
