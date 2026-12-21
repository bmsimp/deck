import type { PreferencesSchema } from '~/desktop/globals/settings';

import { type ComposerState, createComposerState } from './state';

export interface AfterSend {
	/** What the composer has from now on */
	state: ComposerState;
	close: boolean;
}

/**
 * Decides what happens to the composer once a post is sent. Replying to or
 * quoting another post while it was being sent puts that in the composer, which
 * is all that's kept, and keeps it open.
 *
 * @param sent What was in the composer when sending started
 * @param own The composer that the post was sent from
 * @param current The composer that's there now
 * @returns `undefined` if the composer was replaced, which leaves the new one alone
 */
export const getAfterSend = (
	sent: Pick<ComposerState, 'reply' | 'posts'>,
	own: ComposerState,
	current: ComposerState | undefined,
	preferences: PreferencesSchema,
): AfterSend | undefined => {
	if (own !== current) {
		return;
	}

	const state = createComposerState(preferences);
	state.author = own.author;

	let picked = false;

	if (own.reply !== undefined && own.reply !== sent.reply) {
		state.reply = own.reply;
		picked = true;
	}

	// Quotes always go to the last post
	const record = own.posts.at(-1)?.record;
	if (record !== undefined && record !== sent.posts.at(-1)?.record) {
		state.posts[0].record = record;
		picked = true;
	}

	return { state, close: !picked && preferences.composer.afterPosting !== 'keep-open' };
};
