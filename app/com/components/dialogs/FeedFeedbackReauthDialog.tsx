import type { Did } from '@atcute/lexicons';

import { getAccountHandle } from '~/api/globals/agent';

import ReauthDialog from './ReauthDialog';

export interface FeedFeedbackReauthDialogProps {
	/** Expected to be static */
	uid: Did;
}

/** For accounts that signed in before this app asked for permission to send feedback to feeds. */
const FeedFeedbackReauthDialog = ({ uid }: FeedFeedbackReauthDialogProps) => {
	const handle = getAccountHandle(uid);

	return (
		<ReauthDialog did={uid} title="Sign in again to send feedback">
			<p class="text-sm">
				<b>@{handle ?? uid}</b> hasn't given this app permission to send feedback to feeds. Sign in again with
				this account to allow it. Everything else keeps working if you don't.
			</p>

			<p class="text-sm">Signing in leaves this page. Anything in the composer that isn't saved is lost.</p>
		</ReauthDialog>
	);
};

export default FeedFeedbackReauthDialog;
