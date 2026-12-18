import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Did } from '@atcute/lexicons';

import type { ListMembership } from './queries/get-list-memberships';
import { checkOrphanProfiles, queueOrphanIdentity, resolveOrphanIdentity } from './orphan-members';

const PLC_DID = 'did:plc:alicealicealicealicealic' as Did;
const WEB_DID = 'did:web:bob.example.com' as Did;

/** What each URL answers with; anything missing is a 404 */
let routes: Record<string, () => Response>;

const appview = vi.hoisted(() => ({
	/** Actors each `getProfiles` call asked for */
	calls: [] as string[][],
	/** DIDs the AppView still has a profile for */
	live: new Set<string>(),
	failing: false,
	/** Any `getProfiles` call that asks for one of these fails */
	failingActors: new Set<string>(),
}));

vi.mock('./globals/agent', () => ({
	publicAppView: {},
	multiagent: {
		connect: async () => ({
			rpc: {
				get: async (name: string, { params }: { params: { actors: string[] } }) => {
					if (name !== 'app.bsky.actor.getProfiles') {
						throw new Error(`unexpected ${name}`);
					}

					appview.calls.push(params.actors);

					if (appview.failing || params.actors.some((did) => appview.failingActors.has(did))) {
						return { ok: false, status: 502, headers: new Headers(), data: { error: 'UpstreamFailure' } };
					}

					const profiles = params.actors
						.filter((did) => appview.live.has(did))
						.map((did) => ({ did, handle: `${did.slice(8, 13)}.bsky.social`, displayName: 'Still here' }));

					return { ok: true, status: 200, headers: new Headers(), data: { profiles } };
				},
			},
		}),
	},
}));

beforeEach(() => {
	routes = {};
	appview.calls = [];
	appview.live = new Set();
	appview.failing = false;
	appview.failingActors = new Set();

	vi.stubGlobal(
		'fetch',
		vi.fn(async (url: string) => {
			const route = routes[url];
			return route ? route() : new Response('not found', { status: 404 });
		}),
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

const json = (value: unknown) => () => Response.json(value);

describe('resolveOrphanIdentity', () => {
	it('takes the handle from the DID document of an account that is not on Bluesky', async () => {
		routes[`https://plc.directory/${PLC_DID}`] = json({
			id: PLC_DID,
			alsoKnownAs: ['https://example.com', 'at://alice.example.com'],
		});

		expect(await resolveOrphanIdentity(PLC_DID)).toEqual({
			handle: 'alice.example.com',
			status: 'not-on-bluesky',
		});
	});

	it('reads a did:web document from its well-known path', async () => {
		routes['https://bob.example.com/.well-known/did.json'] = json({
			id: WEB_DID,
			alsoKnownAs: ['at://bob.example.com'],
		});

		expect(await resolveOrphanIdentity(WEB_DID)).toEqual({
			handle: 'bob.example.com',
			status: 'not-on-bluesky',
		});
	});

	it('falls back to the last handle in the PLC audit log when the DID document is gone', async () => {
		routes[`https://plc.directory/${PLC_DID}`] = () => new Response('gone', { status: 410 });
		routes[`https://plc.directory/${PLC_DID}/log/audit`] = json([
			{ createdAt: '2024-01-01T00:00:00Z', operation: { type: 'create', handle: 'first.bsky.social' } },
			{
				createdAt: '2024-02-01T00:00:00Z',
				operation: { type: 'plc_operation', alsoKnownAs: ['at://second.example.com'] },
			},
			{ createdAt: '2024-03-01T00:00:00Z', operation: { type: 'plc_tombstone' } },
		]);

		expect(await resolveOrphanIdentity(PLC_DID)).toEqual({
			handle: 'second.example.com',
			status: 'deleted',
		});
	});

	it('does not call an account deleted when its PLC history has no tombstone', async () => {
		routes[`https://plc.directory/${PLC_DID}`] = () => new Response('busy', { status: 503 });
		routes[`https://plc.directory/${PLC_DID}/log/audit`] = json([
			{ createdAt: '2024-01-01T00:00:00Z', operation: { type: 'create', handle: 'first.bsky.social' } },
		]);

		expect(await resolveOrphanIdentity(PLC_DID)).toEqual({
			handle: 'first.bsky.social',
			status: 'unknown',
		});
	});

	it('gives up with no handle when neither the DID document nor the audit log resolves', async () => {
		expect(await resolveOrphanIdentity(PLC_DID)).toEqual({ status: 'unknown' });
		expect(await resolveOrphanIdentity(WEB_DID)).toEqual({ status: 'unknown' });
	});

	it('treats a network failure as unresolved rather than throwing', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				throw new TypeError('Failed to fetch');
			}),
		);

		expect(await resolveOrphanIdentity(PLC_DID)).toEqual({ status: 'unknown' });
	});
});

describe('queueOrphanIdentity', () => {
	it('looks up at most 5 identities at a time', async () => {
		let inflight = 0;
		let peak = 0;
		const release: (() => void)[] = [];

		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				peak = Math.max(peak, ++inflight);
				await new Promise<void>((resolve) => release.push(resolve));
				inflight--;
				return new Response('not found', { status: 404 });
			}),
		);

		const dids = Array.from({ length: 12 }, (_, n) => `did:web:host${n}.example.com` as Did);
		const pending = Promise.all(dids.map((did) => queueOrphanIdentity(did)));

		while ((await Promise.race([pending, Promise.resolve(null)])) === null) {
			await new Promise((resolve) => setTimeout(resolve, 0));
			release.splice(0).forEach((resolve) => resolve());
		}

		expect(peak).toBe(5);
		expect(await pending).toHaveLength(12);
	});
});

const UID = 'did:plc:mememememememememememe' as Did;
const LIST = `at://${UID}/app.bsky.graph.list/self`;

const membership = (n: number): ListMembership => ({
	actor: `did:plc:orphan${String(n).padStart(18, '0')}` as Did,
	itemUri: `at://${UID}/app.bsky.graph.listitem/item${n}`,
	listUri: LIST,
});

describe('checkOrphanProfiles', () => {
	it('keeps an account the AppView still has a profile for out of the prune', async () => {
		const gone = membership(1);
		const live = membership(2);
		appview.live.add(live.actor);

		const result = await checkOrphanProfiles(UID, [gone, live]);

		expect(result.prune).toEqual([gone]);
		expect(result.active).toEqual([
			{ membership: live, profile: expect.objectContaining({ did: live.actor, displayName: 'Still here' }) },
		]);
		expect(result.profilesChecked).toBe(true);
	});

	it('asks for at most 25 profiles at a time', async () => {
		const orphans = Array.from({ length: 30 }, (_, n) => membership(n));

		const result = await checkOrphanProfiles(UID, orphans);

		expect(appview.calls.map((actors) => actors.length)).toEqual([25, 5]);
		expect(result.prune).toEqual(orphans);
	});

	it('prunes every orphan, and says so, when the profile check fails', async () => {
		appview.failing = true;
		const orphans = [membership(1), membership(2)];
		appview.live.add(orphans[1].actor);

		const result = await checkOrphanProfiles(UID, orphans);

		expect(result).toEqual({ prune: orphans, active: [], profilesChecked: false });
	});

	it('still leaves out accounts confirmed live when only some batches fail', async () => {
		const orphans = Array.from({ length: 30 }, (_, n) => membership(n));
		const live = orphans[0];
		appview.live.add(live.actor);

		// first batch (25) answers, second batch (5) fails
		const fail = orphans.slice(25).map((x) => x.actor as string);
		appview.failingActors = new Set(fail);

		const result = await checkOrphanProfiles(UID, orphans);

		expect(result.prune).toEqual(orphans.slice(1));
		expect(result.active.map((x) => x.membership)).toEqual([live]);
		expect(result.profilesChecked).toBe(false);
	});

	it('makes no request when there are no orphans', async () => {
		expect(await checkOrphanProfiles(UID, [])).toEqual({ prune: [], active: [], profilesChecked: true });
		expect(appview.calls).toEqual([]);
	});
});
