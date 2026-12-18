import { Show, createSignal, lazy } from 'solid-js';

import { openModal } from '~/com/globals/modals';

import { acceptRequest, blockAndLeave, getReportedProfile, leaveConvo } from '~/desktop/lib/messages/requests';

import { Button } from '~/com/primitives/button';

import type { ReportFollowUp } from '~/com/components/dialogs/ReportDialog';

import { useChannel } from '../contexts/channel';
import { useChatPane } from '../contexts/chat';
import { getChatName } from '../utils/chat';

const ReportDialog = lazy(() => import('~/com/components/dialogs/ReportDialog'));

/** Asks the viewer what to do with a request */
const RequestActions = () => {
	const { did, firehose, rpc } = useChatPane();
	const { convo } = useChannel();

	const context = { convo, firehose, rpc };

	const [isPending, setIsPending] = createSignal(false);
	const [error, setError] = createSignal<string>();

	const sender = () => getReportedProfile(convo);

	const run = async (action: () => Promise<void>, failure: string) => {
		setIsPending(true);
		setError();

		try {
			await action();
		} catch {
			setError(failure);
		} finally {
			setIsPending(false);
		}
	};

	const blockAndReport = () => {
		const profile = sender()!;
		const name = getChatName(profile);

		const onSent = async (): Promise<ReportFollowUp[]> => {
			const { blocked, left } = await blockAndLeave(context, profile);

			return [
				blocked
					? { text: `You blocked ${name}.` }
					: { text: `We couldn't block ${name}. You can still block them from their profile.`, failed: true },
				left
					? { text: `You left the conversation.` }
					: { text: `We couldn't leave the conversation. You can still decline it.`, failed: true },
			];
		};

		openModal(() => (
			<ReportDialog
				uid={did}
				report={{ type: 'convo', did: profile.did, convoId: convo.id }}
				onSent={onSent}
			/>
		));
	};

	return (
		<div class="border-t border-divider px-3 py-4">
			<p class="text-sm font-bold">
				{(() => {
					const profile = sender();

					if (convo.isGroup) {
						return profile
							? `You were invited to ${getChatName(profile)}'s group`
							: `You were invited to this group`;
					}

					return profile
						? `${getChatName(profile)} wants to chat with you`
						: `The person who sent this request is gone`;
				})()}
			</p>

			<Show when={convo.lockStatus === 'unlocked'}>
				<p class="text-de text-muted-fg">Sending a message also accepts the request.</p>
			</Show>

			<fieldset disabled={isPending()} class="mt-3 flex flex-wrap gap-2">
				<button
					onClick={() => run(() => acceptRequest(context), `Couldn't accept this request, try again.`)}
					class={/* @once */ Button({ variant: 'primary' })}
				>
					Accept
				</button>

				<button
					onClick={() => run(() => leaveConvo(context), `Couldn't decline this request, try again.`)}
					class={/* @once */ Button({ variant: 'outline' })}
				>
					Decline
				</button>

				<Show when={sender()}>
					<button onClick={blockAndReport} class={/* @once */ Button({ variant: 'outline' })}>
						Block and report
					</button>
				</Show>
			</fieldset>

			<Show when={error()}>
				<p class="mt-2 text-de text-negative">{error()}</p>
			</Show>
		</div>
	);
};

export default RequestActions;
