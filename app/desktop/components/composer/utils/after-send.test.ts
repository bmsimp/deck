import { describe, expect, it, vi } from 'vitest';

import type { AfterPosting, PreferencesSchema } from '~/desktop/globals/settings';

import { getAfterSend } from './after-send';
import { type ComposerState, createComposerState } from './state';

vi.mock('~/api/globals/platform', () => ({ systemLanguages: ['en'] }));
vi.mock('~/api/globals/agent', () => ({ multiagent: {} }));

const ALICE = 'did:plc:alicealicealicealicealic';
const BOB = 'did:plc:bobbobbobbobbobbobbobbob';
const POST = `at://${ALICE}/app.bsky.feed.post/3mabcpost22222` as const;
const OTHER_POST = `at://${BOB}/app.bsky.feed.post/3mabcpost33333` as const;

const preferences = {
	language: { defaultPostLanguage: 'system' },
	composer: { tagGroups: [] },
} as unknown as PreferencesSchema;

/** What happens when the composer that sent `sent` has `own` in it by the end */
const finish = (sent: ComposerState, own: ComposerState, afterPosting?: AfterPosting, current = own) =>
	getAfterSend(sent, own, current, { ...preferences, composer: { tagGroups: [], afterPosting } });

/** A composer with a post of two in it, that differs from an empty one in every way it can */
const filled = (changes?: { reply?: string; record?: typeof POST; author?: typeof BOB }): ComposerState => {
	const state = createComposerState(preferences);
	const [first] = state.posts;
	const last = { ...first, text: 'Second', record: changes?.record };

	return {
		...state,
		author: changes?.author ?? ALICE,
		draft: { type: 'device', id: 'draft', author: ALICE },
		reply: changes?.reply,
		gate: { type: 'm' },
		quotesDisabled: true,
		posts: [{ ...first, text: 'First', tags: ['art'], labels: ['nudity'] }, last],
	};
};

describe('the composer after a post is sent', () => {
	it.each([
		['a post', undefined],
		['a reply', { reply: POST }],
		['a quote', { record: POST }],
	])('is emptied and closed after %s, unless it should be kept open', (_, content) => {
		const empty = createComposerState(preferences);

		for (const choice of [undefined, 'close'] as const) {
			expect(finish(filled(content), filled(content), choice)).toEqual({
				state: { ...empty, author: ALICE },
				close: true,
			});
		}

		expect(finish(filled(content), filled(content), 'keep-open')).toEqual({
			state: { ...empty, author: ALICE },
			close: false,
		});
	});

	it.each(['close', 'keep-open'] as const)(
		'stays open with only a reply picked while sending, when set to %s',
		(choice) => {
			for (const sent of [filled(), filled({ reply: POST }), filled({ record: POST })]) {
				const current = { ...sent, author: BOB, reply: OTHER_POST } as ComposerState;
				const empty = createComposerState(preferences);

				expect(finish(sent, current, choice)).toEqual({
					state: { ...empty, author: BOB, reply: OTHER_POST },
					close: false,
				});
			}
		},
	);

	it.each(['close', 'keep-open'] as const)(
		'stays open with only a quote picked while sending, when set to %s',
		(choice) => {
			for (const content of [undefined, { reply: POST }, { record: POST }]) {
				const current = filled({ ...content, author: BOB, record: OTHER_POST as typeof POST });
				const empty = createComposerState(preferences);

				expect(finish(filled(content), current, choice)).toEqual({
					state: { ...empty, author: BOB, posts: [{ ...empty.posts[0], record: OTHER_POST }] },
					close: false,
				});
			}
		},
	);

	it('keeps both a reply and a quote picked while sending', () => {
		const current = filled({ reply: POST, record: OTHER_POST as typeof POST });
		const { state, close } = finish(filled(), current, 'close')!;

		expect(state.reply).toBe(POST);
		expect(state.posts.map((post) => post.record)).toEqual([OTHER_POST]);
		expect(close).toBe(false);
	});

	it.each(['close', 'keep-open'] as const)('is left alone if it was replaced, when set to %s', (choice) => {
		const replacement = filled({ reply: OTHER_POST });

		expect(finish(filled(), filled(), choice, replacement)).toBeUndefined();
	});
});
