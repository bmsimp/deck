import { lazy } from 'solid-js';

import { openModal } from '~/com/globals/modals';

import {
	describeGroupError,
	getGroupPermissions,
	leaveGroup,
	lockAndLeaveGroup,
} from '~/desktop/lib/messages/groups';
import type { ConvoActionContext } from '~/desktop/lib/messages/requests';

const ConfirmDialog = lazy(() => import('~/com/components/dialogs/ConfirmDialog'));

const showFailure = (err: unknown) => {
	openModal(() => (
		<ConfirmDialog title="Couldn't leave the group" body={describeGroupError(err)} confirmation="OK" />
	));
};

const openLockAndLeave = (context: ConvoActionContext, onLeft?: () => void) => {
	openModal(() => (
		<ConfirmDialog
			title="Lock the group and leave?"
			body="You own this group, so you can only leave once it's locked. Nobody will be able to send messages in it anymore."
			confirmation="Lock and leave"
			onConfirm={async () => {
				try {
					await lockAndLeaveGroup(context);
					onLeft?.();
				} catch (err) {
					showFailure(err);
				}
			}}
		/>
	));
};

/**
 * Asks before leaving a group. Its owner has to lock it first, so they're offered that.
 * Open views of the group close themselves once the viewer has left.
 */
export const openLeaveGroupDialog = (context: ConvoActionContext, onLeft?: () => void) => {
	const convo = context.convo;

	if (getGroupPermissions(convo).isOwner && convo.lockStatus === 'unlocked') {
		openLockAndLeave(context, onLeft);
		return;
	}

	openModal(() => (
		<ConfirmDialog
			title="Leave this group?"
			body="Its messages will be deleted for you, but not for the other members."
			confirmation="Leave"
			onConfirm={async () => {
				try {
					const result = await leaveGroup(context);

					if (result === 'owner-must-lock') {
						openLockAndLeave(context, onLeft);
					} else {
						onLeft?.();
					}
				} catch (err) {
					showFailure(err);
				}
			}}
		/>
	));
};
