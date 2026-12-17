import { createSignal } from 'solid-js';

import type { AppBskyFeedDefs, AppBskyFeedThreadgate } from '@atcute/bluesky';

import { dequal } from '~/utils/dequal';

// Only the thread's first post comes with the list of hidden replies, but it's
// the replies that need to know, wherever they're shown.
const [track, trigger] = createSignal(undefined, { equals: false });

/** Hidden replies according to the server, by the URI of the thread's first post. */
const known = new Map<string, string[]>();

/** Our own changes that the server might not return yet, by thread and then by reply. */
const overrides = new Map<string, Map<string, { hidden: boolean; changedAt: number }>>();

/** The server should have caught up by then, so something else must have changed it. */
const OVERRIDE_LIFETIME = 60_000;

export const isReplyHidden = (rootUri: string, replyUri: string): boolean => {
	track();
	return overrides.get(rootUri)?.get(replyUri)?.hidden ?? known.get(rootUri)?.includes(replyUri) ?? false;
};

/** Takes over what the server returned for a thread, no threadgate means that nothing is hidden. */
export const mergeHiddenReplies = (
	rootUri: string,
	threadgate: Pick<AppBskyFeedDefs.ThreadgateView, 'record'> | undefined,
): void => {
	const record = threadgate?.record as Partial<AppBskyFeedThreadgate.Main> | undefined;
	const next: string[] = record?.hiddenReplies ?? [];

	let changed = false;

	const own = overrides.get(rootUri);
	if (own) {
		for (const [replyUri, { hidden, changedAt }] of own) {
			const same = next.includes(replyUri) === hidden;

			if (same || Date.now() - changedAt > OVERRIDE_LIFETIME) {
				own.delete(replyUri);
				changed ||= !same;
			}
		}
	}

	// Happens for every post that's loaded, most of them don't have any
	if (!dequal(known.get(rootUri) ?? [], next)) {
		known.set(rootUri, next);
		changed = true;
	}

	if (changed) {
		trigger();
	}
};

/** Shows our own change until the server returns it as well. */
export const overrideHiddenReply = (rootUri: string, replyUri: string, hidden: boolean): void => {
	let own = overrides.get(rootUri);
	if (!own) {
		overrides.set(rootUri, (own = new Map()));
	}

	own.set(replyUri, { hidden: hidden, changedAt: Date.now() });
	trigger();
};
