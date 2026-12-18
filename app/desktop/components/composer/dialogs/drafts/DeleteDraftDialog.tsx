import type { Did } from '@atcute/lexicons';

import AsyncConfirmDialog from '~/com/components/dialogs/AsyncConfirmDialog';

import { useComposer } from '../../ComposerContext';
import {
	type DraftListItem,
	deleteDeviceDraft,
	deleteSyncedDraft,
	formatDraftError,
	isDeviceDraft,
} from '../../utils/save-draft';

export interface DeleteDraftDialogProps {
	/** Expected to be static */
	draft: DraftListItem;
	/** Account that the draft is listed for, expected to be static */
	uid: Did | undefined;
	onDelete: () => void;
}

const DeleteDraftDialog = ({ draft, uid, onDelete }: DeleteDraftDialogProps) => {
	const composer = useComposer();

	return (
		<AsyncConfirmDialog
			title={`Delete draft?`}
			confirmation="Delete"
			formatError={formatDraftError}
			onConfirm={async () => {
				if (isDeviceDraft(draft)) {
					await deleteDeviceDraft(draft.id);
				} else {
					await deleteSyncedDraft(uid!, draft.id, draft.draft);
				}

				const state = composer.state();
				if (state?.draft?.id === draft.id) {
					state.draft = undefined;
				}

				onDelete();
			}}
		>
			<p class="text-sm">
				{isDeviceDraft(draft) ? (
					<>
						<b>{draft.title}</b> will be deleted, this can't be undone.
					</>
				) : (
					`This draft will be deleted from Bluesky and every app that shows it, this can't be undone.`
				)}
			</p>
		</AsyncConfirmDialog>
	);
};

export default DeleteDraftDialog;
