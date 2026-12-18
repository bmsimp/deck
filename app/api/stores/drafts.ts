import { createSignal } from 'solid-js';

import type { AppBskyDraftDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { dequal } from '~/utils/dequal';

type Draft = AppBskyDraftDefs.Draft;
type DraftView = AppBskyDraftDefs.DraftView;

/** Something that we did to a draft, which the server might not list yet. */
export interface OwnDraftChange {
	/** What it is now, `undefined` if it was deleted */
	view: DraftView | undefined;
	/** What the server might still say it is */
	previous: Draft[];
	changedAt: number;
}

export interface DraftsPage {
	cursor: string | undefined;
	drafts: DraftView[];
	/** When it was asked for */
	requestedAt: number;
}

/** The server should have caught up by then, so something else must have changed it. */
const CHANGE_LIFETIME = 60_000;

const [track, trigger] = createSignal(undefined, { equals: false });

const changes = new Map<Did, Map<string, OwnDraftChange>>();

/** Whether the server would see them as the same. */
export const isSameDraft = (a: Draft, b: Draft): boolean => {
	return a === b || dequal(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
};

/** The last thing that we did to a draft, if the server might not have listed it by then. */
export const getOwnDraftChange = (
	uid: Did,
	id: string,
	requestedAt = Date.now(),
): OwnDraftChange | undefined => {
	const change = changes.get(uid)?.get(id);
	return change && change.changedAt + CHANGE_LIFETIME > requestedAt ? change : undefined;
};

/** Whether the server returned a draft as it was before we changed it. */
export const isDraftOutdated = (change: OwnDraftChange, draft: Draft): boolean => {
	if (!change.view) {
		return true;
	}

	return !isSameDraft(change.view.draft, draft) && change.previous.some((prev) => isSameDraft(prev, draft));
};

/** @param draft what it is now, `undefined` if it was deleted */
export const addOwnDraftChange = (
	uid: Did,
	id: string,
	draft: Draft | undefined,
	previous: Draft | undefined,
): void => {
	let own = changes.get(uid);
	if (!own) {
		changes.set(uid, (own = new Map()));
	}

	const last = getOwnDraftChange(uid, id);
	const now = new Date();

	own.set(id, {
		view: draft && {
			id: id,
			draft: draft,
			createdAt: last?.view?.createdAt ?? now.toISOString(),
			updatedAt: now.toISOString(),
		},
		previous: [...(last?.previous ?? []), ...(previous ? [previous] : [])],
		changedAt: now.getTime(),
	});

	trigger();
};

/** Drafts of an account from newest to oldest, with our own changes to them. Reactive. */
export const listDrafts = (uid: Did, pages: DraftsPage[]): DraftView[] => {
	track();

	const listed = new Map<string, DraftView>();

	for (const page of pages) {
		for (const view of page.drafts) {
			const change = getOwnDraftChange(uid, view.id, page.requestedAt);

			if (!listed.has(view.id) && !(change && isDraftOutdated(change, view.draft))) {
				listed.set(view.id, view);
			}
		}
	}

	const own: DraftView[] = [];

	if (pages.length > 0) {
		for (const [id, { view }] of changes.get(uid) ?? []) {
			if (view && !listed.has(id) && getOwnDraftChange(uid, id, pages[0].requestedAt)) {
				own.push(view);
			}
		}
	}

	// Saved by us just now, so they're newer than anything that's listed
	own.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));

	return [...own, ...listed.values()];
};
