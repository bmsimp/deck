import type { AppBskyActorDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { getDidInfo } from './did';
import type { ListMembership } from './queries/get-list-memberships';
import { fetchProfileBatched } from './queries/get-profile';
import { ResourceMissingError } from './utils/batch-fetch';

/**
 * What can be said about an orphan list member's account without the AppView:
 * - `not-on-bluesky`: its DID document still resolves, so it's deactivated,
 *   suspended or deleted; we don't try to tell which.
 * - `deleted`: its `did:plc` document is gone, and the PLC audit log is all
 *   that's left.
 * - `unknown`: nothing resolved.
 */
export type OrphanStatus = 'not-on-bluesky' | 'deleted' | 'unknown';

export interface OrphanIdentity {
	handle?: string;
	status: OrphanStatus;
}

const getAtHandle = (alsoKnownAs: readonly string[] | undefined): string | undefined => {
	const uri = alsoKnownAs?.find((uri) => uri.startsWith('at://'));
	return uri?.slice(5);
};

interface AuditEntry {
	operation:
		| { type: 'create'; handle: string }
		| { type: 'plc_operation'; alsoKnownAs: string[] }
		| { type: 'plc_tombstone' };
}

const getLastAuditHandle = async (did: Did): Promise<string | undefined> => {
	const response = await fetch(`https://plc.directory/${did}/log/audit`);
	if (!response.ok) {
		throw new Error(`Unable to retrieve PLC audit log, response error ${response.status}`);
	}

	const entries = (await response.json()) as AuditEntry[];

	let handle: string | undefined;
	for (const { operation } of entries) {
		if (operation.type === 'create') {
			handle = operation.handle;
		} else if (operation.type === 'plc_operation') {
			handle = getAtHandle(operation.alsoKnownAs) ?? handle;
		}
	}

	return handle;
};

/**
 * Finds a readable name for an account the AppView has no profile for: the
 * handle in its DID document, else (for a `did:plc` whose document is gone)
 * the last handle in the PLC audit log. Never throws; when nothing resolves,
 * the status is `unknown` and there is no handle.
 */
export const resolveOrphanIdentity = async (did: Did): Promise<OrphanIdentity> => {
	try {
		const doc = await getDidInfo(did);
		return { handle: getAtHandle(doc.alsoKnownAs), status: 'not-on-bluesky' };
	} catch {}

	if (did.startsWith('did:plc:')) {
		try {
			const handle = await getLastAuditHandle(did);
			return { handle, status: 'deleted' };
		} catch {}
	}

	return { status: 'unknown' };
};

const IDENTITY_CONCURRENCY = 5;

let identityActive = 0;
const identityWaiting: (() => void)[] = [];

/**
 * {@link resolveOrphanIdentity}, but at most 5 lookups run at once, so a long
 * list of orphans doesn't fire hundreds of requests together.
 */
export const queueOrphanIdentity = async (did: Did): Promise<OrphanIdentity> => {
	if (identityActive >= IDENTITY_CONCURRENCY) {
		await new Promise<void>((resolve) => identityWaiting.push(resolve));
	} else {
		identityActive++;
	}

	try {
		return await resolveOrphanIdentity(did);
	} finally {
		const next = identityWaiting.shift();
		if (next) {
			// hand our slot straight to the next lookup
			next();
		} else {
			identityActive--;
		}
	}
};

export interface ActiveOrphan {
	membership: ListMembership;
	profile: AppBskyActorDefs.ProfileViewDetailed;
}

export interface OrphanProfileCheck {
	/** Orphans to prune: those with no profile, or every one if the check failed */
	prune: ListMembership[];
	/** Accounts the AppView still has a profile for; they aren't orphans */
	active: ActiveOrphan[];
	/** False when `getProfiles` failed, so nothing could be ruled out */
	checked: boolean;
}

/**
 * Asks the AppView, 25 at a time, which orphan list members it still has a
 * profile for. Those are live accounts whose listitems it hasn't indexed, not
 * orphans, so they're left out of the prune. If the check fails, every orphan
 * is kept in the prune: a failed lookup must never block pruning.
 */
export const checkOrphanProfiles = async (uid: Did, orphans: ListMembership[]): Promise<OrphanProfileCheck> => {
	const results = await Promise.allSettled(orphans.map((orphan) => fetchProfileBatched([uid, orphan.actor])));

	const failed = results.some((r) => r.status === 'rejected' && !(r.reason instanceof ResourceMissingError));
	if (failed) {
		return { prune: orphans, active: [], checked: false };
	}

	const prune: ListMembership[] = [];
	const active: ActiveOrphan[] = [];

	for (let idx = 0, len = orphans.length; idx < len; idx++) {
		const membership = orphans[idx];
		const result = results[idx];

		if (result.status === 'fulfilled') {
			active.push({ membership, profile: result.value });
		} else {
			prune.push(membership);
		}
	}

	return { prune, active, checked: true };
};
