import { type JSX, createEffect } from 'solid-js';

import { createMutation } from '@mary/solid-query';

import { formatQueryError } from '~/api/utils/misc';

import { useModalState } from '../../globals/modals';
import { Button } from '../../primitives/button';
import { DialogActions, DialogBody, DialogHeader, DialogRoot, DialogTitle } from '../../primitives/dialog';

import DialogOverlay from './DialogOverlay';

export interface AsyncConfirmDialogProps {
	title: string;
	children: JSX.Element;
	confirmation: string;
	/** Whether it can't be confirmed yet */
	disabled?: boolean;
	onConfirm: () => Promise<void>;
	/** For errors that need their own explanation */
	formatError?: (err: unknown) => string;
}

/** Stays open until it's done, so that it can tell when something went wrong. */
const AsyncConfirmDialog = (props: AsyncConfirmDialogProps) => {
	const { close, disableBackdropClose } = useModalState();

	const mutation = createMutation(() => ({
		// Fail while offline, instead of waiting for the connection to come back
		networkMode: 'always',
		mutationFn: () => props.onConfirm(),
		onSuccess: () => close(),
	}));

	createEffect(() => {
		disableBackdropClose.value = mutation.isPending;
	});

	return (
		<DialogOverlay>
			<fieldset disabled={mutation.isPending} class={/* @once */ DialogRoot({ size: 'sm' })}>
				<div class={/* @once */ DialogHeader()}>
					<h1 class={/* @once */ DialogTitle()}>{props.title}</h1>
				</div>

				<div class={/* @once */ DialogBody({ class: 'flex flex-col gap-4', scrollable: true })}>
					{props.children}

					{mutation.isError && (
						<p role="alert" class="text-sm text-red-600 dark:text-red-400">
							That didn't work: {(props.formatError ?? formatQueryError)(mutation.error)}
						</p>
					)}
				</div>

				<div class={/* @once */ DialogActions()}>
					<button onClick={close} class={/* @once */ Button({ variant: 'ghost' })}>
						Cancel
					</button>
					<button
						disabled={props.disabled}
						onClick={() => mutation.mutate()}
						class={/* @once */ Button({ variant: 'primary' })}
					>
						{props.confirmation}
					</button>
				</div>
			</fieldset>
		</DialogOverlay>
	);
};

export default AsyncConfirmDialog;
