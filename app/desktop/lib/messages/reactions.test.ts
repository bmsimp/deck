import { describe, expect, it } from 'vitest';

import { ok } from '@atcute/client';

import { ALICE, BOB, ME, createFakeChatServer, reaction } from './fake-chat-server';
import { getReactionError, groupReactions } from './reactions';

describe('groupReactions', () => {
	it('counts each emoji once, in the order they were first used', () => {
		const groups = groupReactions([reaction('👍', ALICE), reaction('❤️', BOB), reaction('👍', ME)]);

		expect([...groups]).toEqual([
			['👍', [ALICE, ME]],
			['❤️', [BOB]],
		]);
	});
});

describe('getReactionError', () => {
	const failWith = async (error: string) => {
		const server = createFakeChatServer();
		server.failing.add('chat.bsky.convo.addReaction');
		server.error = error;

		const input = { convoId: 'g', messageId: '1', value: '👍' };
		return ok(server.rpc.post('chat.bsky.convo.addReaction', { input })).then(
			() => undefined,
			(err) => getReactionError(err),
		);
	};

	it('explains the errors the server names', async () => {
		expect(await failWith('ReactionLimitReached')).toBe(`You can't add more reactions to this message.`);
		expect(await failWith('ReactionMessageDeleted')).toBe(`This message was deleted.`);
		expect(await failWith('InternalServerError')).toBe(`Couldn't change your reaction, try again.`);
		expect(getReactionError(new TypeError('offline'))).toBe(`Couldn't change your reaction, try again.`);
	});
});
