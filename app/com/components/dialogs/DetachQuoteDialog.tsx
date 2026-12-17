import { useQueryClient } from '@mary/solid-query';

import { updateQuoteDetached } from '~/api/mutations/update-gates';
import { getPost, getPostKey } from '~/api/queries/get-post';
import type { SignalizedPost } from '~/api/stores/posts';

import AsyncConfirmDialog from './AsyncConfirmDialog';

export interface DetachQuoteDialogProps {
	/** Expected to be static, has to quote a post by the account that loaded it */
	post: SignalizedPost;
	/** Expected to be static */
	detach: boolean;
}

// The record reaches the AppView a little after putRecord returns.
const INDEXING_DELAY = 3_000;

const DetachQuoteDialog = (props: DetachQuoteDialogProps) => {
	const queryClient = useQueryClient();
	const { post, detach } = props;

	return (
		<AsyncConfirmDialog
			title={detach ? `Detach quote?` : `Reattach quote?`}
			confirmation={detach ? `Detach` : `Reattach`}
			onConfirm={async () => {
				await updateQuoteDetached(post, detach);

				if (!detach) {
					setTimeout(() => {
						queryClient.prefetchQuery({
							queryKey: getPostKey(post.uid, post.uri),
							queryFn: getPost,
							staleTime: 0,
						});
					}, INDEXING_DELAY);
				}
			}}
		>
			<p class="text-sm">
				{detach
					? `Your post will be removed from this quote post for everyone, and replaced with a placeholder.`
					: `Your post will be shown in this quote post again.`}
			</p>
		</AsyncConfirmDialog>
	);
};

export default DetachQuoteDialog;
