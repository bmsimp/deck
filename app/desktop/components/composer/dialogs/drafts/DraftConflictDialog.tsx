import { closeModal } from '~/com/globals/modals';

import { Button } from '~/com/primitives/button';
import { DialogActions, DialogBody, DialogHeader, DialogRoot, DialogTitle } from '~/com/primitives/dialog';

import DialogOverlay from '~/com/components/dialogs/DialogOverlay';

import type { ConflictChoice } from '../../utils/save-draft';

export interface DraftConflictDialogProps {
	onChoose: (choice: ConflictChoice) => void;
}

const DraftConflictDialog = (props: DraftConflictDialogProps) => {
	const choose = (choice: ConflictChoice) => {
		closeModal();
		props.onChoose(choice);
	};

	return (
		<DialogOverlay>
			<div class={/* @once */ DialogRoot({ size: 'sm' })}>
				<div class={/* @once */ DialogHeader()}>
					<h1 class={/* @once */ DialogTitle()}>This draft was changed elsewhere</h1>
				</div>

				<div class={/* @once */ DialogBody()}>
					<p class="text-sm">
						It's no longer what it was when you opened it here. You can replace it with what's in the
						composer, or keep it and save yours as a new draft.
					</p>
				</div>

				<div class={/* @once */ DialogActions()}>
					<button onClick={closeModal} class={/* @once */ Button({ variant: 'ghost' })}>
						Cancel
					</button>
					<button onClick={() => choose('overwrite')} class={/* @once */ Button({ variant: 'outline' })}>
						Overwrite
					</button>
					<button onClick={() => choose('create')} class={/* @once */ Button({ variant: 'primary' })}>
						Save as new draft
					</button>
				</div>
			</div>
		</DialogOverlay>
	);
};

export default DraftConflictDialog;
