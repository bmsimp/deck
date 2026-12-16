import { describe, expect, it } from 'vitest';

import type { AppBskyActorDefs } from '@atcute/bluesky';

import { getProfileLinkLabel, withPronouns } from './profile';

const link = (
	url: string,
	extra?: Partial<AppBskyActorDefs.ProfileLinkView>,
): AppBskyActorDefs.ProfileLinkView => {
	return {
		uri: 'at://did:plc:alice/app.bsky.actor.link/3mabclink',
		cid: 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
		// Typed as a URI, but the appview's data isn't trusted, so tests feed bad URLs too.
		url: url as AppBskyActorDefs.ProfileLinkView['url'],
		...extra,
	};
};

describe('getProfileLinkLabel', () => {
	it('uses the title when set', () => {
		expect(getProfileLinkLabel(link('https://example.com/a', { title: 'My blog' }))).toBe('My blog');
	});

	it('falls back to the domain without www', () => {
		expect(getProfileLinkLabel(link('https://www.Example.com/a/b?c'))).toBe('example.com');
	});

	it('falls back to the domain when the title is blank', () => {
		expect(getProfileLinkLabel(link('https://example.com', { title: '   ' }))).toBe('example.com');
	});

	it('hides links that are not http(s) URLs', () => {
		expect(getProfileLinkLabel(link('javascript:alert(1)', { title: 'x' }))).toBeNull();
		expect(getProfileLinkLabel(link('not a url'))).toBeNull();
	});

	it('hides links that carry labels', () => {
		const labels = [
			{
				src: 'did:plc:alice',
				uri: 'at://did:plc:alice/app.bsky.actor.link/3mabclink',
				val: 'porn',
				cts: '2026-01-01T00:00:00.000Z',
			},
		] as AppBskyActorDefs.ProfileLinkView['labels'];

		expect(getProfileLinkLabel(link('https://example.com', { title: 'x', labels }))).toBeNull();
	});
});

describe('withPronouns', () => {
	it('saves pronouns trimmed', () => {
		expect(withPronouns({ $type: 'app.bsky.actor.profile', displayName: 'A' }, '  she/her ')).toEqual({
			$type: 'app.bsky.actor.profile',
			displayName: 'A',
			pronouns: 'she/her',
		});
	});

	it('removes the field when the text is blank', () => {
		expect(withPronouns({ $type: 'app.bsky.actor.profile', pronouns: 'he/him' }, '   ')).toEqual({
			$type: 'app.bsky.actor.profile',
		});
	});
});
