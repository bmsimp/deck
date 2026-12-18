import { Show, createResource, createSignal } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import { getCachedConvo } from '~/api/stores/convo';
import type { SignalizedProfile } from '~/api/stores/profiles';

import { addGroupMembers, describeGroupError, getGroupMembers } from '~/desktop/lib/messages/groups';

import { Button } from '~/com/primitives/button';
import { IconButton } from '~/com/primitives/icon-button';

import CircularProgress from '~/com/components/CircularProgress';

import ArrowLeftIcon from '~/com/icons/baseline-arrow-left';

import PeoplePicker from '../components/PeoplePicker';
import { useChatPane } from '../contexts/chat';
import type { ViewKind, ViewParams } from '../contexts/router';

const AddGroupMembersView = ({ id }: ViewParams<ViewKind.ADD_GROUP_MEMBERS>) => {
	const { did, rpc, router } = useChatPane();

	// Only opened from the group's details, which loaded it
	const convo = getCachedConvo(did, id);

	const [members, setMembers] = createSignal<SignalizedProfile[]>([]);
	const [isPending, setIsPending] = createSignal(false);
	const [error, setError] = createSignal<string>();

	// The conversation only lists some of a group's members
	const [memberDids] = createResource(
		() => convo,
		async (convo) => {
			const dids = new Set<Did>([did]);
			let cursor: string | undefined;

			try {
				do {
					const page = await getGroupMembers({ rpc, convo }, cursor, 100);

					page.members.forEach((member) => dids.add(member.profile.did));
					cursor = page.cursor;
				} while (cursor);
			} catch {
				// Falls back to the members the conversation lists, the server rejects the rest
			}

			return dids;
		},
	);

	const isMember = (member: Did) => {
		return !!memberDids()?.has(member) || !!convo?.recipients.value.some((r) => r.did === member);
	};

	const remaining = () => {
		const group = convo?.group;
		return group ? Math.max(0, group.memberLimit - group.memberCount) : undefined;
	};

	const submit = async () => {
		if (!convo || isPending() || members().length === 0) {
			return;
		}

		setIsPending(true);
		setError();

		try {
			await addGroupMembers(
				{ rpc, convo },
				members().map((p) => p.did),
			);

			router.back();
		} catch (err) {
			setError(describeGroupError(err));
		} finally {
			setIsPending(false);
		}
	};

	return (
		<>
			<div class="flex h-13 shrink-0 items-center gap-2 border-b border-divider px-4">
				<button
					title="Return to previous screen"
					onClick={router.back}
					class={/* @once */ IconButton({ edge: 'left' })}
				>
					<ArrowLeftIcon />
				</button>

				<p class="grow overflow-hidden text-ellipsis whitespace-nowrap text-base font-bold leading-5">
					Add people
				</p>

				<Show when={isPending()}>
					<CircularProgress />
				</Show>

				<button
					onClick={submit}
					disabled={!convo || isPending() || members().length === 0}
					class={/* @once */ Button({ variant: 'primary' })}
				>
					Add
				</button>
			</div>

			<div class="flex min-h-0 grow flex-col overflow-y-auto">
				<div class="flex shrink-0 flex-col gap-2 px-4 pt-4">
					<p class="text-de text-muted-fg">
						{remaining() === 0
							? `This group is full.`
							: `People you add get a request, and join once they accept it.`}
					</p>

					<Show when={error()}>
						<p class="text-de text-negative">{error()}</p>
					</Show>
				</div>

				<PeoplePicker
					selected={members()}
					onChange={setMembers}
					isMember={isMember}
					limit={remaining()}
					disabled={isPending()}
					autofocus
				/>
			</div>
		</>
	);
};

export default AddGroupMembersView;
