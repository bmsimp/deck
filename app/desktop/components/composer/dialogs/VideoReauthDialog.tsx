import type { Did } from '@atcute/lexicons';
import { createMutation } from '@mary/solid-query';

import { startOAuthLogin } from '~/api/oauth';
import { formatQueryError } from '~/api/utils/misc';

import { closeModal } from '~/com/globals/modals';

import { Button } from '~/com/primitives/button';
import { DialogActions, DialogBody, DialogHeader, DialogRoot, DialogTitle } from '~/com/primitives/dialog';

import DialogOverlay from '~/com/components/dialogs/DialogOverlay';

export interface VideoReauthDialogProps {
	/** Expected to be static */
	did: Did;
	/** Expected to be static */
	handle: string;
	/** Whether there's something in the composer that would be lost, expected to be static */
	hasContents: boolean;
}

/** For accounts that signed in before this app asked for permission to upload videos. */
const VideoReauthDialog = ({ did, handle, hasContents }: VideoReauthDialogProps) => {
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
					<h1 class={/* @once */ DialogTitle()}>Sign in again to post videos</h1>
				</div>

				<div class={/* @once */ DialogBody({ padded: true, class: 'flex flex-col gap-2' })}>
					<p class="text-sm">
						<b>@{handle}</b> hasn't given this app permission to upload videos. Sign in again with this
						account to allow it. Everything else keeps working if you don't.
					</p>

					{hasContents && (
						<p class="text-sm">
							Signing in leaves this page. To keep what's in the composer, cancel and save it as a draft
							first.
						</p>
					)}

					{reauth.error && <p class="text-de text-red-500">{formatQueryError(reauth.error)}</p>}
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

export default VideoReauthDialog;
