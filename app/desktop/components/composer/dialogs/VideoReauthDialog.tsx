import type { Did } from '@atcute/lexicons';

import ReauthDialog from '~/com/components/dialogs/ReauthDialog';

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
	return (
		<ReauthDialog did={did} title="Sign in again to post videos">
			<p class="text-sm">
				<b>@{handle}</b> hasn't given this app permission to upload videos. Sign in again with this account to
				allow it. Everything else keeps working if you don't.
			</p>

			{hasContents && (
				<p class="text-sm">
					Signing in leaves this page. To keep what's in the composer, cancel and save it as a draft first.
				</p>
			)}
		</ReauthDialog>
	);
};

export default VideoReauthDialog;
