import { describe, expect, it } from 'vitest';

import {
	OAUTH_FALLBACK_SCOPE,
	OAUTH_SCOPE,
	hasChatScope,
	hasFeedFeedbackScope,
	hasVideoScope,
} from './oauth';

/** What accounts signed in before video upload were granted. */
const SCOPE_BEFORE_VIDEO =
	'atproto include:app.bsky.authFullApp?aud=did:web:api.bsky.app%23bsky_appview ' +
	'include:chat.bsky.authFullChatClient?aud=did:web:api.bsky.chat%23bsky_chat blob:image/* ' +
	'rpc:app.bsky.actor.getPreferences?aud=* rpc:app.bsky.actor.putPreferences?aud=* ' +
	'rpc:com.atproto.moderation.createReport?aud=*';

describe('permission to upload videos', () => {
	it('comes with the scopes requested at sign-in', () => {
		expect(hasVideoScope(OAUTH_SCOPE)).toBe(true);
		expect(hasVideoScope(OAUTH_FALLBACK_SCOPE)).toBe(true);
	});

	it('is missing from accounts signed in before it was requested', () => {
		expect(hasVideoScope(SCOPE_BEFORE_VIDEO)).toBe(false);
	});

	it.each([
		['no upload limits', 'atproto rpc:com.atproto.repo.uploadBlob?aud=*'],
		['no blob upload', 'atproto rpc:app.bsky.video.getUploadLimits?aud=*'],
		[
			'one other audience',
			'atproto rpc?lxm=com.atproto.repo.uploadBlob&lxm=app.bsky.video.getUploadLimits&aud=did:web:a.test%23b',
		],
	])('needs every scope: %s', (_name, scope) => {
		expect(hasVideoScope(scope)).toBe(false);
	});

	it('is recognized when the server joins scopes together', () => {
		const scope = 'atproto rpc?lxm=app.bsky.video.getUploadLimits&lxm=com.atproto.repo.uploadBlob&aud=*';
		expect(hasVideoScope(scope)).toBe(true);
	});
});

describe('permission to send feedback to feeds', () => {
	it('comes with the scopes requested at sign-in', () => {
		expect(hasFeedFeedbackScope(OAUTH_SCOPE)).toBe(true);
		expect(hasFeedFeedbackScope(OAUTH_FALLBACK_SCOPE)).toBe(true);
	});

	it('is missing from accounts signed in before it was requested', () => {
		expect(hasFeedFeedbackScope(SCOPE_BEFORE_VIDEO)).toBe(false);
	});

	it("isn't what the app view's permission set grants", () => {
		const methods = 'lxm=app.bsky.feed.getFeed&lxm=app.bsky.feed.sendInteractions';

		expect(hasFeedFeedbackScope(`atproto rpc?${methods}&aud=did:web:api.bsky.app%23bsky_appview`)).toBe(
			false,
		);
		expect(hasFeedFeedbackScope(`atproto rpc?${methods}&aud=*`)).toBe(true);
	});
});

describe('permission to use Bluesky chat', () => {
	it('comes with the scopes requested at sign-in', () => {
		expect(hasChatScope(OAUTH_SCOPE)).toBe(true);
		expect(hasChatScope(OAUTH_FALLBACK_SCOPE)).toBe(true);
	});

	it.each([
		[
			'audience last',
			'rpc?lxm=chat.bsky.convo.getLog&lxm=chat.bsky.convo.sendMessage&aud=did:web:api.bsky.chat%23bsky_chat',
		],
		[
			'audience first',
			'rpc?aud=did:web:api.bsky.chat%23bsky_chat&lxm=chat.bsky.convo.getLog&lxm=chat.bsky.convo.sendMessage',
		],
		['another method first', 'rpc?lxm=app.bsky.feed.getTimeline&lxm=chat.bsky.convo.sendMessage&aud=*'],
		['a single method', 'rpc:chat.bsky.convo.sendMessage?aud=did:web:api.bsky.chat%23bsky_chat'],
		['every method', 'rpc:*?aud=did:web:api.bsky.chat%23bsky_chat'],
	])('is recognized when the server expands the permission set: %s', (_name, scope) => {
		expect(hasChatScope(`atproto ${scope} repo:chat.bsky.actor.declaration blob:image/*`)).toBe(true);
	});

	it.each([
		['nothing for chat', 'atproto transition:generic'],
		['only the declaration record', 'atproto repo:chat.bsky.actor.declaration'],
		[
			'only methods of other services',
			'atproto rpc?lxm=app.bsky.feed.getTimeline&lxm=app.bsky.feed.getFeed&aud=did:web:api.bsky.app%23bsky_appview',
		],
		['every method of another service', 'atproto rpc:*?aud=did:web:api.bsky.app%23bsky_appview'],
		[
			'chat methods for another service',
			'atproto rpc?lxm=chat.bsky.convo.getLog&lxm=chat.bsky.convo.sendMessage&aud=did:web:chat.test%23chat',
		],
	])('is missing with %s', (_name, scope) => {
		expect(hasChatScope(scope)).toBe(false);
	});
});
