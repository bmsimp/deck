import { createMemo, createSignal } from 'solid-js';

import { type ThreadData, collapseHiddenReplies } from '~/api/models/threads';
import { isReplyHidden } from '~/api/stores/hidden-replies';

/** The replies to show, where hidden ones are collapsed until they're revealed. */
export const createThreadItems = (data: () => ThreadData) => {
	const [revealed, setRevealed] = createSignal<string[]>([]);

	const items = createMemo(() => {
		const { post, descendants } = data();

		const root = post.record.value.reply?.root.uri ?? post.uri;
		const $revealed = revealed();

		return collapseHiddenReplies(descendants, (reply) => {
			return !$revealed.includes(reply.uri) && isReplyHidden(root, reply.uri);
		});
	});

	return { items, reveal: (uri: string) => setRevealed([...revealed(), uri]) };
};
