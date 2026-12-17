import { createEffect, createMemo, createSignal } from 'solid-js';

import { type ThreadData, collapseHiddenReplies } from '~/api/models/threads';
import { isReplyHidden } from '~/api/stores/hidden-replies';

/** The replies to show, where hidden ones are collapsed until they're revealed. */
export const createThreadItems = (data: () => ThreadData) => {
	const [revealed, setRevealed] = createSignal<string[]>([]);

	const root = () => {
		const post = data().post;
		return post.record.value.reply?.root.uri ?? post.uri;
	};

	createEffect(() => {
		const $revealed = revealed();
		const next = $revealed.filter((uri) => isReplyHidden(root(), uri));

		// Replies that are hidden again later should collapse again
		if (next.length !== $revealed.length) {
			setRevealed(next);
		}
	});

	const items = createMemo(() => {
		const $root = root();
		const $revealed = revealed();

		return collapseHiddenReplies(data().descendants, (reply) => {
			return !$revealed.includes(reply.uri) && isReplyHidden($root, reply.uri);
		});
	});

	return { items, reveal: (uri: string) => setRevealed([...revealed(), uri]) };
};
