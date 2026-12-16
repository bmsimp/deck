import { describe, expect, it } from 'vitest';

import type { AppBskyActorDefs } from '@atcute/bluesky';

import { mergeProfile } from './profiles';

const UID = 'did:plc:mememememememememememe';
const DID = 'did:plc:alicealicealicealicealic';

const LINK: AppBskyActorDefs.ProfileLinkView = {
	uri: `at://${DID}/app.bsky.actor.link/3mabclink`,
	cid: 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
	url: 'https://example.com',
};

const basic = (extra?: Partial<AppBskyActorDefs.ProfileViewBasic>): AppBskyActorDefs.ProfileViewBasic => {
	return { did: DID, handle: 'alice.test', ...extra };
};

const detailed = (
	extra?: Partial<AppBskyActorDefs.ProfileViewDetailed>,
): AppBskyActorDefs.ProfileViewDetailed => {
	return { did: DID, handle: 'alice.test', postsCount: 1, ...extra };
};

describe('mergeProfile pronouns and links', () => {
	it('takes pronouns and links from a detailed view, keeps links on a basic view, and clears them on a detailed view without links', () => {
		const profile = mergeProfile(UID, detailed({ pronouns: 'she/her', links: [LINK] }));
		expect(profile.pronouns.value).toBe('she/her');
		expect(profile.links.value).toEqual([LINK]);

		mergeProfile(UID, basic({ pronouns: 'they/them' }));
		expect(profile.pronouns.value).toBe('they/them');
		expect(profile.links.value).toEqual([LINK]);

		mergeProfile(UID, detailed());
		expect(profile.pronouns.value).toBeUndefined();
		expect(profile.links.value).toEqual([]);
	});
});
