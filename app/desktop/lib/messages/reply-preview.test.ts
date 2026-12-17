import { describe, expect, it } from 'vitest';

import { ALICE, message } from './fake-chat-server';
import { getReplyPreview } from './reply-preview';

const nothingDeleted = () => false;

describe('getReplyPreview', () => {
	it('shows who wrote the message and what it said', () => {
		expect(getReplyPreview(message('1', ALICE), nothingDeleted)).toEqual({
			sender: ALICE,
			text: 'message 1',
			isPlaceholder: false,
		});
	});

	it('says so if there was only an attachment', () => {
		const preview = getReplyPreview(message('1', ALICE, { text: '' }), nothingDeleted);
		expect(preview).toEqual({ sender: ALICE, text: 'Sent an attachment', isPlaceholder: true });
	});

	it("doesn't show what a deleted message said", () => {
		const deleted = { sender: ALICE, text: 'Message deleted', isPlaceholder: true };
		const { $type: _, text: __, ...rest } = message('1', ALICE);

		expect(getReplyPreview(message('1', ALICE), (id) => id === '1')).toEqual(deleted);
		expect(
			getReplyPreview({ $type: 'chat.bsky.convo.defs#deletedMessageView', ...rest }, nothingDeleted),
		).toEqual(deleted);
	});

	it('explains when the message is from before you joined', () => {
		expect(
			getReplyPreview({ $type: 'chat.bsky.convo.defs#messageBeforeUserJoinedGroupView' }, nothingDeleted),
		).toEqual({ text: 'Sent before you joined', isPlaceholder: true });
	});
});
