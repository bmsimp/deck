import { describe, expect, it } from 'vitest';

import { ALICE, BOB, ME, reaction } from './fake-chat-server';
import { groupReactions } from './reactions';

describe('groupReactions', () => {
	it('counts each emoji once, in the order they were first used', () => {
		const groups = groupReactions([reaction('👍', ALICE), reaction('❤️', BOB), reaction('👍', ME)]);

		expect([...groups]).toEqual([
			['👍', [ALICE, ME]],
			['❤️', [BOB]],
		]);
	});
});
