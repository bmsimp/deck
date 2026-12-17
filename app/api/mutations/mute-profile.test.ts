import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppBskyActorDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { mergeProfile } from '../stores/profiles';

import { getProfileMute, updateProfileMute } from './mute-profile';

const UID = 'did:plc:mememememememememememe';
const OTHER_UID = 'did:plc:otherotherotherotherothe';

const server = vi.hoisted(() => ({
	calls: [] as [uid: string, name: string, input: object][],
	failing: false,
}));

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async (uid: string) => ({
			rpc: {
				post: async (name: string, { input }: { input: object }) => {
					server.calls.push([uid, name, input]);

					return server.failing
						? { ok: false, status: 500, headers: new Headers(), data: { error: 'InternalServerError' } }
						: { ok: true, status: 200, headers: new Headers(), data: null };
				},
			},
		}),
	},
}));

let count = 0;
const createProfile = (viewer?: AppBskyActorDefs.ViewerState, uid: Did = UID) => {
	const did: Did = `did:plc:alice${count++}`;
	return mergeProfile(uid, { did, handle: 'alice.test', viewer });
};

const viewerOf = (profile: ReturnType<typeof createProfile>) => {
	return {
		muted: !!profile.viewer.muted.value,
		mutedOnlyReposts: !!profile.viewer.mutedOnlyReposts.value,
		mutedOnlyQuoteposts: !!profile.viewer.mutedOnlyQuoteposts.value,
	};
};

beforeEach(() => {
	server.calls = [];
	server.failing = false;
});

describe('updateProfileMute', () => {
	it.each([
		['everything', { muted: true, mutedOnlyReposts: false, mutedOnlyQuoteposts: false }, {}],
		['reposts', { muted: false, mutedOnlyReposts: true, mutedOnlyQuoteposts: false }, { onlyReposts: true }],
		[
			'quoteposts',
			{ muted: false, mutedOnlyReposts: false, mutedOnlyQuoteposts: true },
			{ onlyQuoteposts: true },
		],
		[
			'reposts+quoteposts',
			{ muted: false, mutedOnlyReposts: true, mutedOnlyQuoteposts: true },
			{ onlyReposts: true, onlyQuoteposts: true },
		],
	] as const)('muting %s sends the matching muteActor input', async (choice, viewer, scope) => {
		const profile = createProfile();

		const promise = updateProfileMute(profile, choice);
		expect(viewerOf(profile)).toEqual(viewer);

		await promise;
		expect(server.calls).toEqual([[UID, 'app.bsky.graph.muteActor', { actor: profile.did, ...scope }]]);
		expect(viewerOf(profile)).toEqual(viewer);
		expect(getProfileMute(profile)).toBe(choice);
	});

	it('changing one scope sends the other as it was', async () => {
		const profile = createProfile({ mutedOnlyReposts: true });
		expect(getProfileMute(profile)).toBe('reposts');

		await updateProfileMute(profile, 'reposts+quoteposts');

		expect(server.calls).toEqual([
			[UID, 'app.bsky.graph.muteActor', { actor: profile.did, onlyReposts: true, onlyQuoteposts: true }],
		]);
	});

	it('a full mute clears both scoped flags', async () => {
		const profile = createProfile({ mutedOnlyReposts: true, mutedOnlyQuoteposts: true });

		await updateProfileMute(profile, 'everything');

		expect(server.calls).toEqual([[UID, 'app.bsky.graph.muteActor', { actor: profile.did }]]);
		expect(viewerOf(profile)).toEqual({ muted: true, mutedOnlyReposts: false, mutedOnlyQuoteposts: false });
	});

	it.each([
		['a full mute', { muted: true }],
		['a scoped mute', { mutedOnlyReposts: true, mutedOnlyQuoteposts: true }],
	])('unmuting %s clears all three flags', async (_, viewer) => {
		const profile = createProfile(viewer);

		await updateProfileMute(profile, 'none');

		expect(server.calls).toEqual([[UID, 'app.bsky.graph.unmuteActor', { actor: profile.did }]]);
		expect(viewerOf(profile)).toEqual({ muted: false, mutedOnlyReposts: false, mutedOnlyQuoteposts: false });
		expect(getProfileMute(profile)).toBe('none');
	});

	it('a failed save restores what Bluesky last confirmed', async () => {
		const profile = createProfile({ mutedOnlyQuoteposts: true });
		server.failing = true;

		const promise = updateProfileMute(profile, 'reposts');
		expect(getProfileMute(profile)).toBe('reposts');

		await expect(promise).rejects.toThrow();
		expect(viewerOf(profile)).toEqual({ muted: false, mutedOnlyReposts: false, mutedOnlyQuoteposts: true });
	});

	it("doesn't change another account's state", async () => {
		const profile = createProfile();
		const other = mergeProfile(OTHER_UID, { did: profile.did, handle: 'alice.test' });

		await updateProfileMute(profile, 'reposts');

		expect(server.calls.map(([uid]) => uid)).toEqual([UID]);
		expect(getProfileMute(other)).toBe('none');
	});
});

describe('mergeProfile', () => {
	it('picks up a scoped mute made in another app', () => {
		const profile = createProfile();
		expect(getProfileMute(profile)).toBe('none');

		mergeProfile(UID, { did: profile.did, handle: 'alice.test', viewer: { mutedOnlyQuoteposts: true } });
		expect(getProfileMute(profile)).toBe('quoteposts');

		mergeProfile(UID, { did: profile.did, handle: 'alice.test', viewer: {} });
		expect(getProfileMute(profile)).toBe('none');
	});

	it('reads muted as a full mute, as it is for a list mute too', () => {
		const profile = createProfile({ muted: true, mutedOnlyReposts: false });
		expect(getProfileMute(profile)).toBe('everything');
	});
});
