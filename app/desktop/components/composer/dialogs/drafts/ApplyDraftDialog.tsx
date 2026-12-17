import type { Did } from '@atcute/lexicons';

import { preferences } from '~/desktop/globals/settings';

import AsyncConfirmDialog from '~/com/components/dialogs/AsyncConfirmDialog';

import { useComposer } from '../../ComposerContext';
import { useDraftContext } from '../../utils/draft-context';
import {
	type DraftListItem,
	formatDraftError,
	isDeviceDraft,
	openDeviceDraft,
	openSyncedDraft,
} from '../../utils/save-draft';

export interface ApplyDraftDialogProps {
	/** Expected to be static */
	draft: DraftListItem;
	/** Account that the draft is listed for, expected to be static */
	uid: Did | undefined;
}

const ApplyDraftDialog = ({ draft, uid }: ApplyDraftDialogProps) => {
	const composer = useComposer();
	const context = useDraftContext();

	return (
		<AsyncConfirmDialog
			title={`Use draft?`}
			confirmation="Confirm"
			formatError={formatDraftError}
			onConfirm={async () => {
				const state = isDeviceDraft(draft)
					? openDeviceDraft(draft, uid, preferences.ui.defaultReplyGate)
					: await openSyncedDraft(uid!, draft, context);

				composer.replace(state);
			}}
		>
			<p class="text-sm">
				{isDeviceDraft(draft) ? <b>{draft.title}</b> : `This draft`} will replace your current work. It stays
				in your drafts until you post it.
			</p>
		</AsyncConfirmDialog>
	);
};

export default ApplyDraftDialog;
