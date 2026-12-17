import { createSignal } from 'solid-js';

import { createMutation } from '@mary/solid-query';

import { useModalState } from '~/com/globals/modals';

import { model, modelChecked } from '~/utils/input';

import { Button } from '~/com/primitives/button';
import { DialogActions, DialogBody, DialogHeader, DialogRoot, DialogTitle } from '~/com/primitives/dialog';
import { Input } from '~/com/primitives/input';

import DialogOverlay from '~/com/components/dialogs/DialogOverlay';
import Checkbox from '~/com/components/inputs/Checkbox';

import { useComposer } from '../../ComposerContext';
import { formatDraftError, saveDeviceDraft } from '../../utils/save-draft';

export interface SaveDraftDialogProps {
	onSave: () => void;
}

/** Saves what's in the composer as a new device draft. */
const SaveDraftDialog = (props: SaveDraftDialogProps) => {
	const composer = useComposer();
	const { close } = useModalState();

	const [name, setName] = createSignal('Unnamed draft');
	const [clear, setClear] = createSignal(true);

	const state = composer.state()!;
	const isReply = state.reply !== undefined;

	const mutation = createMutation(() => ({
		// Doesn't need a connection
		networkMode: 'always',
		mutationFn: () => saveDeviceDraft(state, name().trim()),
		onSuccess: ({ id, author }) => {
			close();

			if (clear()) {
				composer._reset();
			} else {
				state.draft = { type: 'device', id, author };
			}

			props.onSave();
		},
		onError: (err) => console.error(`Failed to save draft`, err),
	}));

	const handleSubmit = (ev: SubmitEvent) => {
		ev.preventDefault();

		if (!mutation.isPending) {
			mutation.mutate();
		}
	};

	return (
		<DialogOverlay>
			<form onSubmit={handleSubmit} class={/* @once */ DialogRoot({ size: 'sm' })}>
				<div class={/* @once */ DialogHeader()}>
					<h1 class={/* @once */ DialogTitle()}>Save on this device</h1>
				</div>

				<div class={/* @once */ DialogBody({ class: 'flex flex-col gap-4', scrollable: true })}>
					<p class="text-sm">
						{isReply
							? `Drafts on Bluesky can't be replies, so this one is kept only in this browser.`
							: `This draft is kept only in this browser.`}
					</p>

					<label class="block">
						<span class="mb-2 block text-sm font-medium leading-6 text-primary">Name</span>
						<input
							ref={model(name, setName)}
							type="text"
							required
							pattern=".*\S+.*"
							class={/* @once */ Input()}
						/>
					</label>

					<label class="flex items-center gap-3 py-2">
						<Checkbox ref={modelChecked(clear, setClear)} />
						<span class="text-sm">Clear the composer</span>
					</label>

					{mutation.isError && (
						<p role="alert" class="text-sm text-red-600 dark:text-red-400">
							Couldn't save the draft. {formatDraftError(mutation.error)}
						</p>
					)}
				</div>

				<div class={/* @once */ DialogActions()}>
					<button type="button" onClick={close} class={/* @once */ Button({ variant: 'ghost' })}>
						Cancel
					</button>

					<button
						type="submit"
						disabled={mutation.isPending}
						class={/* @once */ Button({ variant: 'primary' })}
					>
						Save
					</button>
				</div>
			</form>
		</DialogOverlay>
	);
};

export default SaveDraftDialog;
