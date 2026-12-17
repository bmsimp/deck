import type { AppBskyDraftDefs } from '@atcute/bluesky';
import { ClientResponseError } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import * as TID from '@atcute/tid';

import type { InteractionSettings } from '~/api/interaction-settings';
import { DraftPendingError, createDraft, deleteDraft, findDraft, updateDraft } from '~/api/mutations/drafts';
import { iterateDrafts } from '~/api/queries/get-drafts';
import { isSameDraft } from '~/api/stores/drafts';
import { formatQueryError } from '~/api/utils/misc';

import { hydrateState, serializeState } from './device-draft';
import { type ComposerDraft, getDraftDb } from './draft-db';
import { type DeviceGate, getDraftGate } from './interaction';
import type { ComposerState, OpenDeviceDraft, OpenDraft, OpenSyncedDraft } from './state';
import {
	buildSyncedDraft,
	getDraftExtra,
	getDraftMediaPaths,
	getSyncProblem,
	readSyncedDraft,
} from './synced-draft';
import {
	deleteDetails,
	deleteMedia,
	getDetails,
	getDeviceId,
	getMedia,
	getStored,
	putDetails,
	putMedia,
} from './synced-draft-db';

type Draft = AppBskyDraftDefs.Draft;
type DraftView = AppBskyDraftDefs.DraftView;

export interface DraftContext {
	/** What would apply to the posts if they were sent now */
	resolveSettings: (
		uid: Did,
		choices: Pick<ComposerState, 'reply' | 'gate' | 'quotesDisabled'>,
	) => Promise<InteractionSettings>;
	resolveCid: (uid: Did, uri: string) => Promise<string>;
	defaultLanguages: string[];
}

/** Anything newer might belong to a draft that isn't listed yet */
const MIN_CLEANUP_AGE = 24 * 60 * 60 * 1_000;

/** Its message is meant to be shown as is */
export class DraftError extends Error {
	name = 'DraftError';
}

/** The draft is on Bluesky, but it had to stay on this device too. Trying again would make another one. */
export class DraftCopiedError extends DraftError {
	name = 'DraftCopiedError';
}

export const formatDraftError = (err: unknown): string => {
	if (err instanceof DraftError || err instanceof DraftPendingError) {
		return err.message;
	}
	if (err instanceof ClientResponseError && err.error === 'DraftLimitReached') {
		return `This account has as many drafts as Bluesky allows. Delete some to make room.`;
	}
	if (err instanceof TypeError) {
		return `Couldn't reach Bluesky, check your internet connection.`;
	}
	if (err instanceof DOMException) {
		if (err.name === 'TimeoutError') {
			return `Bluesky took too long to answer.`;
		}
		if (err.name === 'QuotaExceededError') {
			return `There isn't enough space left in this browser.`;
		}
	}

	return formatQueryError(err);
};

/** Whether a draft is for the account, and not only open while another one is chosen. */
const isDraftFor = (draft: OpenDraft, uid: Did | undefined): boolean => {
	return draft.author === uid || (draft.type === 'device' && draft.author === undefined);
};

export type SavePlan =
	| { type: 'synced'; existing: OpenSyncedDraft | undefined }
	| { type: 'device'; existing: OpenDeviceDraft | undefined };

/** Nothing that's only on this device gets uploaded by saving it again. */
export const getSavePlan = (state: Pick<ComposerState, 'author' | 'draft' | 'reply'>): SavePlan => {
	const { author, draft, reply } = state;
	const existing = draft && isDraftFor(draft, author) ? draft : undefined;

	// Bluesky's drafts can't store what's being replied to
	if (!author || reply || draft?.type === 'device') {
		return { type: 'device', existing: existing?.type === 'device' ? existing : undefined };
	}

	return { type: 'synced', existing: existing?.type === 'synced' ? existing : undefined };
};

export type SaveResult =
	| {
			type: 'saved';
			draft: OpenSyncedDraft;
			/** Whether this browser kept what Bluesky can't store: hidden tags and languages */
			remembered: boolean;
	  }
	/** The draft was changed elsewhere, nothing was saved */
	| { type: 'conflict' };

/** What to do with a draft that was changed elsewhere since it was opened. */
export type ConflictChoice = 'overwrite' | 'create';

/** Saves what's in the composer to Bluesky. Throws if that fails, the composer isn't changed. */
export const saveSyncedDraft = async (
	state: ComposerState,
	context: DraftContext,
	onConflict: 'ask' | ConflictChoice = 'ask',
): Promise<SaveResult> => {
	const plan = getSavePlan(state);
	if (plan.type !== 'synced') {
		throw new DraftError(`This draft can only be saved on this device.`);
	}

	const uid = state.author!;
	const posts = state.posts;

	const problem = getSyncProblem(posts);
	if (problem) {
		throw new DraftError(problem);
	}

	const opened = state.draft?.type === 'synced' ? state.draft.draft : undefined;

	let existing = plan.existing;
	let current: Draft | undefined;

	if (existing) {
		current = await findDraft(uid, existing.id);

		if (!current) {
			existing = undefined;
		} else if (!isSameDraft(current, existing.draft)) {
			if (onConflict === 'ask') {
				return { type: 'conflict' };
			}
			if (onConflict === 'create') {
				existing = undefined;
			}
		}
	}

	const uris = new Set(posts.map((post) => post.record).filter((uri) => uri !== undefined));
	const cids = new Map(
		await Promise.all(
			Array.from(uris, async (uri): Promise<[string, string]> => {
				const known = opened && getKnownCid(opened, uri);
				return [uri, known ?? (await context.resolveCid(uid, uri))];
			}),
		),
	);

	const { draft, media, details } = await buildSyncedDraft(posts, {
		settings: await context.resolveSettings(uid, state),
		deviceId: await getDeviceId(),
		extra: opened && getDraftExtra(opened),
		// Another draft gets its own copies, so that either of them can be deleted
		paths: existing ? existing.paths : new Map(),
		cids: cids,
	});

	// Comes first, as a draft without its media can't be fixed afterwards
	const added = await putMedia(uid, media);

	let id: string;
	try {
		if (existing) {
			id = existing.id;
			await updateDraft(uid, id, draft, current!);
		} else {
			id = await createDraft(uid, draft);
		}
	} catch (err) {
		// Unless Bluesky refused, it might have been saved after all. `cleanUpDraftStorage` finds out
		if (err instanceof ClientResponseError && err.status < 500) {
			await ignoreErrors(deleteMedia(added));
		}

		throw err;
	}

	// The draft is saved at this point, so these can't make it fail
	const remembered = await ignoreErrors(putDetails(uid, id, details));
	if (existing) {
		await ignoreErrors(deleteMedia(getDraftMediaPaths(existing.draft).filter((path) => !media.has(path))));
	}

	const paths = new Map(Array.from(media, ([path, { file }]) => [file, path]));
	return { type: 'saved', draft: { type: 'synced', id, author: uid, draft, paths }, remembered };
};

const getKnownCid = (draft: Draft, uri: string): string | undefined => {
	const embeds = draft.posts.flatMap((post) => post.embedRecords ?? []);
	return embeds.find(({ record }) => record.uri === uri)?.record.cid;
};

/** Returns whether it succeeded. */
const ignoreErrors = async (promise: Promise<unknown>): Promise<boolean> => {
	try {
		await promise;
		return true;
	} catch (err) {
		console.error(`Failed to update what's stored for drafts`, err);
		return false;
	}
};

/** What the composer needs for editing the draft. */
export const openSyncedDraft = async (
	uid: Did,
	{ id, draft }: DraftView,
	{ defaultLanguages }: Pick<DraftContext, 'defaultLanguages'>,
): Promise<ComposerState> => {
	const [deviceId, media, details] = await Promise.all([
		getDeviceId(),
		getMedia(getDraftMediaPaths(draft)),
		getDetails(uid, id),
	]);

	const { posts, gate, quotesDisabled, paths } = readSyncedDraft(draft, {
		media,
		details,
		deviceId,
		defaultLanguages,
	});

	return {
		author: uid,
		draft: { type: 'synced', id, author: uid, draft, paths },
		reply: undefined,
		posts: posts,
		gate: gate,
		quotesDisabled: quotesDisabled,
	};
};

export const deleteSyncedDraft = async (uid: Did, id: string, draft: Draft): Promise<void> => {
	await deleteDraft(uid, id);

	await ignoreErrors(deleteMedia(getDraftMediaPaths(draft)));
	await ignoreErrors(deleteDetails(uid, [id]));
};

/** When it was last saved. */
export const getDeviceDraftDate = (draft: ComposerDraft): number => {
	return draft.updatedAt ?? draft.createdAt;
};

/** Drafts that can be used with the account, in no particular order. */
export const getDeviceDrafts = async (uid: Did | undefined): Promise<ComposerDraft[]> => {
	const db = await getDraftDb();
	const drafts = await db.getAll('drafts');

	return drafts.filter((draft) => draft.author === undefined || draft.author === uid);
};

export const saveDeviceDraft = async (state: ComposerState, title: string): Promise<ComposerDraft> => {
	const draft: ComposerDraft = {
		id: TID.now(),
		title: title,
		createdAt: Date.now(),
		author: state.author,
		state: serializeState(state),
	};

	const db = await getDraftDb();
	await db.add('drafts', draft, draft.id);

	return draft;
};

/** Saves what's in the composer to the device draft that's open. */
export const updateDeviceDraft = async (id: string, state: ComposerState): Promise<ComposerDraft> => {
	const db = await getDraftDb();
	const existing = await db.get('drafts', id);

	const draft: ComposerDraft = {
		id: id,
		title: existing?.title ?? 'Unnamed draft',
		createdAt: existing?.createdAt ?? Date.now(),
		updatedAt: Date.now(),
		author: state.author,
		state: serializeState(state),
	};

	await db.put('drafts', draft, id);
	return draft;
};

/** What the composer needs for editing the draft. */
export const openDeviceDraft = (
	draft: ComposerDraft,
	/** For drafts that don't have an account */
	uid: Did | undefined,
	deviceGate: DeviceGate,
): ComposerState => {
	return {
		author: draft.author ?? uid,
		draft: { type: 'device', id: draft.id, author: draft.author },
		...hydrateState(draft.state, getDraftGate(draft.state, deviceGate)),
	};
};

export const deleteDeviceDraft = async (id: string): Promise<void> => {
	const db = await getDraftDb();
	await db.delete('drafts', id);
};

/** Turns a device draft into a synced draft. The device draft is kept if this throws. */
export const moveDraftToBluesky = async (
	draft: ComposerDraft,
	/** For drafts that don't have an account */
	uid: Did,
	deviceGate: DeviceGate,
	context: DraftContext,
): Promise<OpenSyncedDraft> => {
	const state = openDeviceDraft(draft, uid, deviceGate);
	const result = await saveSyncedDraft({ ...state, draft: undefined }, context);

	if (result.type !== 'saved') {
		throw new Error(`A new draft can't conflict with anything`);
	}
	if (!result.remembered) {
		throw new DraftCopiedError(
			`Bluesky has the draft now, but this browser couldn't keep its hidden tags and languages, so it's still on this device too.`,
		);
	}

	try {
		await deleteDeviceDraft(draft.id);
	} catch (err) {
		throw new DraftCopiedError(`It was saved to Bluesky, but it couldn't be removed from this device.`, {
			cause: err,
		});
	}

	return result.draft;
};

/** Deletes the draft that the posts came from, unless it's for another account. */
export const deletePostedDraft = async (draft: OpenDraft, uid: Did): Promise<void> => {
	if (!isDraftFor(draft, uid)) {
		return;
	}

	if (draft.type === 'synced') {
		await deleteSyncedDraft(uid, draft.id, draft.draft);
	} else {
		await deleteDeviceDraft(draft.id);
	}
};

export type DraftListItem = DraftView | ComposerDraft;

export const isDeviceDraft = (draft: DraftListItem): draft is ComposerDraft => {
	return 'state' in draft;
};

/** Puts both kinds in one list, from newest to oldest. */
export const mergeDrafts = (
	synced: DraftView[],
	device: ComposerDraft[],
	/** Whether there are older synced drafts that weren't loaded yet */
	hasMore: boolean,
): DraftListItem[] => {
	const items: DraftListItem[] = [];
	const rest = [...device].sort((a, b) => getDeviceDraftDate(b) - getDeviceDraftDate(a));

	for (const draft of synced) {
		const date = Date.parse(draft.updatedAt);

		while (rest.length > 0 && getDeviceDraftDate(rest[0]) > date) {
			items.push(rest.shift()!);
		}

		items.push(draft);
	}

	if (!hasMore) {
		items.push(...rest);
	}

	return items;
};

/** Removes what's stored for drafts that were deleted elsewhere. */
export const cleanUpDraftStorage = async (
	uid: Did,
	/** Every draft the account has */
	listed: DraftView[],
): Promise<void> => {
	const stored = await getStored(uid);
	const isOld = ({ savedAt }: { savedAt: number }) => Date.now() - savedAt > MIN_CLEANUP_AGE;

	const findUnused = (views: DraftView[]) => {
		const ids = new Set(views.map((view) => view.id));
		const paths = new Set(views.flatMap((view) => getDraftMediaPaths(view.draft)));

		return {
			ids: stored.details.filter((x) => isOld(x) && !ids.has(x.id)).map((x) => x.id),
			paths: stored.media.filter((x) => isOld(x) && !paths.has(x.path)).map((x) => x.path),
		};
	};

	let unused = findUnused(listed);
	if (unused.ids.length === 0 && unused.paths.length === 0) {
		return;
	}

	// Drafts that get updated while the list is being loaded can be missing from
	// it, as they move to a page that was loaded already. Make sure they're gone.
	const current = [...listed];
	for await (const view of iterateDrafts(uid)) {
		current.push(view);
	}

	unused = findUnused(current);

	await deleteMedia(unused.paths);
	await deleteDetails(uid, unused.ids);
};
