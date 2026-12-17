import { describe, expect, it, vi } from 'vitest';

import { isReplyHidden, mergeHiddenReplies, overrideHiddenReply } from './hidden-replies';

const post = (rkey: string) => `at://did:plc:alicealicealicealicealic/app.bsky.feed.post/${rkey}`;
const gate = (...hiddenReplies: string[]) => ({ record: { hiddenReplies } });

describe('hidden replies', () => {
	it('follows what the server says', () => {
		const root = post('a');

		expect(isReplyHidden(root, post('reply'))).toBe(false);

		mergeHiddenReplies(root, gate(post('reply')));
		expect(isReplyHidden(root, post('reply'))).toBe(true);
		expect(isReplyHidden(root, post('other'))).toBe(false);

		mergeHiddenReplies(root, undefined);
		expect(isReplyHidden(root, post('reply'))).toBe(false);
	});

	it('keeps our own change until the server has caught up with it', () => {
		const root = post('b');

		overrideHiddenReply(root, post('reply'), true);
		mergeHiddenReplies(root, undefined);
		expect(isReplyHidden(root, post('reply'))).toBe(true);

		mergeHiddenReplies(root, gate(post('reply')));
		// Another app showed it again
		mergeHiddenReplies(root, gate());
		expect(isReplyHidden(root, post('reply'))).toBe(false);
	});

	it('believes the server over an old change of ours', () => {
		const root = post('c');
		vi.useFakeTimers();

		try {
			overrideHiddenReply(root, post('reply'), true);
			vi.advanceTimersByTime(5 * 60_000);

			// Another app showed it again before we ever saw it hidden
			mergeHiddenReplies(root, undefined);
			expect(isReplyHidden(root, post('reply'))).toBe(false);
		} finally {
			vi.useRealTimers();
		}
	});
});
