import type { AppBskyDraftDefs } from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import type { QueryFunctionContext as QC } from '@mary/solid-query';

import { multiagent } from '../globals/agent';
import type { DraftsPage } from '../stores/drafts';
import { followAbortSignal } from '../utils/misc';
import { wrapInfiniteQuery } from '../utils/query';

const TIMEOUT = 30_000;

const fetchDrafts = async (
	uid: Did,
	limit: number,
	cursor: string | undefined,
	signal?: AbortSignal,
): Promise<DraftsPage> => {
	const requestedAt = Date.now();
	const agent = await multiagent.connect(uid);

	const data = await ok(
		agent.rpc.get('app.bsky.draft.getDrafts', {
			signal: followAbortSignal([signal, AbortSignal.timeout(TIMEOUT)]),
			params: { limit, cursor },
		}),
	);

	return {
		// The end of the list can be an empty cursor
		cursor: data.cursor || undefined,
		drafts: data.drafts,
		requestedAt: requestedAt,
	};
};

/** Use `listDrafts` on the pages, the server can take a moment to list our own changes */
export const getDraftsKey = (uid: Did) => {
	return ['getDrafts', uid] as const;
};
export const getDrafts = wrapInfiniteQuery(
	(ctx: QC<ReturnType<typeof getDraftsKey>, string | undefined>): Promise<DraftsPage> => {
		const [, uid] = ctx.queryKey;
		return fetchDrafts(uid, 25, ctx.pageParam, ctx.signal);
	},
);

/** Goes through the account's drafts, from the most recently updated one. */
export async function* iterateDrafts(uid: Did): AsyncGenerator<AppBskyDraftDefs.DraftView> {
	let cursor: string | undefined;

	do {
		const page: DraftsPage = await fetchDrafts(uid, 100, cursor);
		yield* page.drafts;

		cursor = page.cursor;
	} while (cursor !== undefined);
}
