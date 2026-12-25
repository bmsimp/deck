import { openModal } from '~/com/globals/modals';

import ConfirmDialog from '~/com/components/dialogs/ConfirmDialog';

export const confirmDeletePane = (deletePane: () => void) => {
	openModal(() => (
		<ConfirmDialog
			title="Delete column?"
			body="This can't be undone, the column will be deleted from this deck."
			confirmation="Delete"
			onConfirm={deletePane}
		/>
	));
};
