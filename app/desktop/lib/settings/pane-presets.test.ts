import { beforeAll, describe, expect, it, vi } from 'vitest';

import { filterNotificationSlices } from '~/api/queries/get-notifications';

vi.mock('~/api/globals/agent', () => ({ multiagent: {} }));

let presets: typeof import('./pane-presets');

beforeAll(async () => {
	presets = await import('./pane-presets');
});

describe('Mentions column', () => {
	it('is a notifications column with only mentions, replies and quotes', () => {
		const types = [
			'follow',
			'like',
			'mention',
			'quote',
			'reply',
			'repost',
			'starterpack-joined',
			'verified',
			'unverified',
			'like-via-repost',
			'repost-via-repost',
			'subscribed-post',
			'contact-match',
		];
		const pane = presets.createMentionsPane();
		const shown = filterNotificationSlices(types.map((type) => ({ type })) as any, pane.mask);

		expect(pane).toMatchObject({ type: 'notifications', title: 'Mentions' });
		expect(shown.map((slice) => slice.type)).toEqual(['mention', 'quote', 'reply']);
	});
});

describe('Hashtag column', () => {
	it.each(['cats', '#cats', '＃cats', '  #cats '])(
		'searches for the latest posts with the tag in "%s"',
		(input) => {
			expect(presets.createHashtagPane(input)).toEqual({ type: 'search', query: '#cats', sort: 'latest' });
		},
	);

	it.each(['', ' ', '#', '#cats #dogs', 'cat people', 'a'.repeat(65)])('is refused for "%s"', (input) => {
		expect(presets.createHashtagPane(input)).toBeUndefined();
	});
});
