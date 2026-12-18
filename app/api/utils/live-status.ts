import type { AppBskyActorDefs, AppBskyEmbedExternal } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import {
	ContextContentList,
	ContextContentMedia,
	type ModerationCause,
	type ModerationOptions,
	TargetContent,
	decideLabelModeration,
	getModerationUI,
} from '../moderation';
import { safeUrlParse } from '../richtext/renderer';

/**
 * Returns the stream that someone's live status links to, or null if they
 * aren't live. They also don't count as live when the labels on their status hide
 * it from the viewing account, or when there's no website to send people to.
 */
export const getLiveStream = (
	status: AppBskyActorDefs.StatusView | undefined,
	did: Did,
	opts: ModerationOptions,
	now = Date.now(),
): AppBskyEmbedExternal.ViewExternal | null => {
	if (status?.status !== 'app.bsky.actor.status#live' || !status.isActive || status.isDisabled) {
		return null;
	}

	// `isActive` was decided when the status loaded, which can be a while ago
	if (status.expiresAt && Date.parse(status.expiresAt) <= now) {
		return null;
	}

	const stream = status.embed?.external;
	if (!stream || !safeUrlParse(stream.uri)) {
		return null;
	}

	const causes: ModerationCause[] = [];
	decideLabelModeration(causes, TargetContent, status.labels, did, opts);

	// Neither the ring nor the card can hold a content warning, so don't show those either
	const ui = getModerationUI(causes, ContextContentList);
	if (ui.f.length > 0 || ui.b.length > 0) {
		return null;
	}

	if (getModerationUI(causes, ContextContentMedia).b.length > 0) {
		return { ...stream, thumb: undefined };
	}

	return stream;
};
