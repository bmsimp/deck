import { updateReplyHidden } from '~/api/mutations/update-gates';
import type { SignalizedPost } from '~/api/stores/posts';

import AsyncConfirmDialog from './AsyncConfirmDialog';

export interface HideReplyDialogProps {
	/** Expected to be static, has to be a reply to a thread by the account that loaded it */
	post: SignalizedPost;
	/** Expected to be static */
	hide: boolean;
}

const HideReplyDialog = (props: HideReplyDialogProps) => {
	const { post, hide } = props;

	return (
		<AsyncConfirmDialog
			title={hide ? `Hide reply?` : `Show reply?`}
			confirmation={hide ? `Hide` : `Show`}
			onConfirm={() => updateReplyHidden(post, hide)}
		>
			<p class="text-sm">
				{hide
					? `This reply, and the replies to it, will be collapsed in your thread for everyone. They can still be opened.`
					: `This reply will no longer be collapsed in your thread.`}
			</p>
		</AsyncConfirmDialog>
	);
};

export default HideReplyDialog;
