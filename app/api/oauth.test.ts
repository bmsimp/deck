import { describe, expect, it } from 'vitest';

import { OAUTH_FALLBACK_SCOPE, OAUTH_SCOPE, hasVideoScope } from './oauth';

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
