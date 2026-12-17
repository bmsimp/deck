import type { AppBskyDraftDefs } from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';

import { multiagent } from '../globals/agent';
import { iterateDrafts } from '../queries/get-drafts';
import { addOwnDraftChange, getOwnDraftChange, isDraftOutdated } from '../stores/drafts';

type Draft = AppBskyDraftDefs.Draft;

const TIMEOUT = 30_000;

const LIST_ATTEMPTS = 5;
const LIST_DELAY = 1_000;

export const createDraft = async (uid: Did, draft: Draft): Promise<string> => {
	const agent = await multiagent.connect(uid);

	const { id } = await ok(
		agent.rpc.post('app.bsky.draft.createDraft', {
			signal: AbortSignal.timeout(TIMEOUT),
			input: { draft },
		}),
	);

	addOwnDraftChange(uid, id, draft, undefined);
	return id;
};

/**
 * Bluesky ignores updates to drafts that don't exist, and says nothing about it.
 * Use `findDraft` first.
 */
export const updateDraft = async (uid: Did, id: string, draft: Draft, previous: Draft): Promise<void> => {
	const agent = await multiagent.connect(uid);

	await ok(
		agent.rpc.post('app.bsky.draft.updateDraft', {
			signal: AbortSignal.timeout(TIMEOUT),
			as: null,
			input: { draft: { id, draft } },
		}),
	);

	addOwnDraftChange(uid, id, draft, previous);
};

export const deleteDraft = async (uid: Did, id: string): Promise<void> => {
	const agent = await multiagent.connect(uid);

	await ok(
		agent.rpc.post('app.bsky.draft.deleteDraft', {
			signal: AbortSignal.timeout(TIMEOUT),
			as: null,
			input: { id },
		}),
	);

	addOwnDraftChange(uid, id, undefined, undefined);
};

/** The list doesn't have our own last save yet, so it can't tell what a draft is. */
export class DraftPendingError extends Error {
	name = 'DraftPendingError';
}

/** What a draft is right now, `undefined` if it's gone. There's no way to ask for only one. */
export const findDraft = async (uid: Did, id: string): Promise<Draft | undefined> => {
	for (let attempt = 1; ; attempt++) {
		const change = getOwnDraftChange(uid, id);

		if (change && !change.view) {
			return undefined;
		}

		for await (const view of iterateDrafts(uid)) {
			if (view.id === id) {
				return change && isDraftOutdated(change, view.draft) ? change.view!.draft : view.draft;
			}
		}

		if (!change) {
			return undefined;
		}

		// It can take a moment for a new draft to be listed. Until it is, there's no
		// telling whether it's still there to be updated.
		if (attempt === LIST_ATTEMPTS) {
			throw new DraftPendingError(
				`Bluesky is still processing the last save of this draft, try again in a minute.`,
			);
		}

		await new Promise((resolve) => setTimeout(resolve, LIST_DELAY));
	}
};
