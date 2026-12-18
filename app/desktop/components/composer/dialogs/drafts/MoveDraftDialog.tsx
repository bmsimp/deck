import { createSignal } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import { getAccountHandle } from '~/api/globals/agent';

import { preferences } from '~/desktop/globals/settings';

import AsyncConfirmDialog from '~/com/components/dialogs/AsyncConfirmDialog';

import { useComposer } from '../../ComposerContext';
import { useDraftContext } from '../../utils/draft-context';
import type { ComposerDraft } from '../../utils/draft-db';
import { DraftCopiedError, formatDraftError, moveDraftToBluesky } from '../../utils/save-draft';

export interface MoveDraftDialogProps {
	/** Expected to be static */
	draft: ComposerDraft;
	/** Account to use if the draft has none, expected to be static */
	uid: Did;
	onMove: () => void;
}

const MoveDraftDialog = ({ draft, uid, onMove }: MoveDraftDialogProps) => {
	const composer = useComposer();
	const context = useDraftContext();

	const [copied, setCopied] = createSignal(false);

	const hasMedia = draft.state.posts.some((post) => post.images.length > 0 || post.video);

	return (
		<AsyncConfirmDialog
			title={`Move to Bluesky?`}
			confirmation="Move"
			disabled={copied()}
			formatError={formatDraftError}
			onConfirm={async () => {
				const moved = await moveDraftToBluesky(draft, uid, preferences.ui.defaultReplyGate, context).catch(
					(err) => {
						setCopied(err instanceof DraftCopiedError);
						throw err;
					},
				);

				const state = composer.state();
				if (state?.draft?.id === draft.id) {
					state.draft = moved;
				}

				onMove();
			}}
		>
			<p class="text-sm">
				This draft will be stored on Bluesky for <b>@{getAccountHandle(draft.author ?? uid)}</b>, and shows up
				in other apps that this account uses. Its name, <b>{draft.title}</b>, won't be kept.
			</p>

			{hasMedia && <p class="text-sm">Images and videos aren't uploaded, they stay in this browser.</p>}
		</AsyncConfirmDialog>
	);
};

export default MoveDraftDialog;
