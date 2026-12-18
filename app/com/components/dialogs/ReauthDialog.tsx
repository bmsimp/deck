import type { JSX } from 'solid-js';

import type { Did } from '@atcute/lexicons';
import { createMutation } from '@mary/solid-query';

import { startOAuthLogin } from '~/api/oauth';
import { formatQueryError } from '~/api/utils/misc';

import { closeModal } from '../../globals/modals';
import { Button } from '../../primitives/button';
import { DialogActions, DialogBody, DialogHeader, DialogRoot, DialogTitle } from '../../primitives/dialog';

import DialogOverlay from './DialogOverlay';

export interface ReauthDialogProps {
	/** Expected to be static */
	did: Did;
	/** Expected to be static */
	title: string;
	children: JSX.Element;
}

/** For accounts that signed in before this app asked for a permission it now needs. */
const ReauthDialog = (props: ReauthDialogProps) => {
	const { did, title } = props;

	const reauth = createMutation(() => ({
		mutationFn: () => {
			// Redirects the page away on success.
			return startOAuthLogin({ target: { type: 'account', identifier: did } });
		},
	}));

	return (
		<DialogOverlay>
			<div class={/* @once */ DialogRoot({ size: 'sm' })}>
				<div class={/* @once */ DialogHeader()}>
					<h1 class={/* @once */ DialogTitle()}>{title}</h1>
				</div>

				<div class={/* @once */ DialogBody({ padded: true, class: 'flex flex-col gap-2' })}>
					{props.children}

					{reauth.error && <p class="text-de text-negative">{formatQueryError(reauth.error)}</p>}
				</div>

				<div class={/* @once */ DialogActions()}>
					<button onClick={closeModal} class={/* @once */ Button({ variant: 'ghost' })}>
						Cancel
					</button>

					<button
						disabled={reauth.isPending}
						onClick={() => reauth.mutate()}
						class={/* @once */ Button({ variant: 'primary' })}
					>
						Sign in again
					</button>
				</div>
			</div>
		</DialogOverlay>
	);
};

export default ReauthDialog;
