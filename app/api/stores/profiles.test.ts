import { describe, expect, it } from 'vitest';

import type { AppBskyActorDefs } from '@atcute/bluesky';

import { mergeConvoMember } from './convo';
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

describe('mergeProfile activity subscriptions', () => {
	const uid = 'did:plc:subscribersubscribersub1';
	const subscribed = { activitySubscription: { post: true, reply: false } };

	it('only lets views that can tell remove the subscription', () => {
		const profile = mergeProfile(uid, detailed({ viewer: subscribed }));
		expect(profile.viewer.activitySubscription.value).toEqual({ post: true, reply: false });

		// Bluesky leaves it out of these, even when there is a subscription
		mergeProfile(uid, basic({ viewer: { muted: false } }));
		expect(profile.viewer.activitySubscription.value).toEqual({ post: true, reply: false });

		mergeProfile(uid, detailed({ viewer: { muted: false } }));
		expect(profile.viewer.activitySubscription.value).toBeUndefined();

		// The list of subscriptions does include it
		mergeProfile(uid, basic({ viewer: { activitySubscription: { post: true, reply: true } } }));
		expect(profile.viewer.activitySubscription.value).toEqual({ post: true, reply: true });
	});

	it('keeps who the account lets subscribe, which is its followers unless it says otherwise', () => {
		const profile = mergeProfile(uid, detailed());
		expect(profile.associated.value.activitySubscription.allowSubscriptions).toBe('followers');

		mergeProfile(uid, basic({ associated: { activitySubscription: { allowSubscriptions: 'mutuals' } } }));
		expect(profile.associated.value.activitySubscription.allowSubscriptions).toBe('mutuals');

		mergeProfile(uid, basic());
		expect(profile.associated.value.activitySubscription.allowSubscriptions).toBe('mutuals');
	});
});

describe('mergeProfile live status', () => {
	const uid = 'did:plc:viewerviewerviewerviewer';

	const status: AppBskyActorDefs.StatusView = {
		status: 'app.bsky.actor.status#live',
		record: {},
		isActive: true,
	};

	it('follows any Bluesky view, which leave it out once the stream is over', () => {
		const profile = mergeProfile(uid, basic({ status }));
		expect(profile.status.value).toEqual(status);

		mergeProfile(uid, basic());
		expect(profile.status.value).toBeUndefined();

		mergeProfile(uid, detailed({ status }));
		expect(profile.status.value).toEqual(status);
	});

	it('is kept when a chat loads the same person, as chats never include it', () => {
		const profile = mergeProfile(uid, basic({ status }));

		mergeConvoMember(uid, { did: DID, handle: 'alice.test', displayName: 'Alice' });
		expect(profile.displayName.value).toBe('Alice');
		expect(profile.status.value).toEqual(status);
	});
});
