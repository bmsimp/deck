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

/**
 * @param following Whether the viewer follows the author, for quotes that don't tell.
 * Only muted words go by it, keyword filters keep working like they always have.
 */
export const decideQuote = (
	quote: AppBskyEmbedRecord.ViewRecord,
	opts: ModerationOptions,
	following = !!quote.author.viewer?.following,
) => {
	const accu: ModerationCause[] = decideBasicProfile(quote.author, opts);

	const author = quote.author;

	const record = quote.value as AppBskyFeedPost.Main;
	const text = record.text + unwrapPostEmbedText(quote.embeds?.[0]);

	decideLabelModeration(accu, TargetContent, quote.labels, author.did, opts);
	decideMutedKeywordModeration(accu, text, !!author.viewer?.following, PreferenceWarn, opts);
	decideMutedWordModeration(accu, author.did, { record, embed: quote.embeds?.[0], following }, opts);

	return accu;
};
