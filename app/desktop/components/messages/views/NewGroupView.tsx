import { Show, createSignal } from 'solid-js';

import type { SignalizedProfile } from '~/api/stores/profiles';

import { model } from '~/utils/input';

import { checkGroupName, createGroupCreator, describeGroupError } from '~/desktop/lib/messages/groups';

import { Button } from '~/com/primitives/button';
import { IconButton } from '~/com/primitives/icon-button';
import { Input } from '~/com/primitives/input';

import CircularProgress from '~/com/components/CircularProgress';

import ArrowLeftIcon from '~/com/icons/baseline-arrow-left';

import PeoplePicker from '../components/PeoplePicker';
import { useChatPane } from '../contexts/chat';
import { ViewKind, type ViewParams } from '../contexts/router';

const NewGroupView = ({}: ViewParams<ViewKind.NEW_GROUP>) => {
	const { did, rpc, router } = useChatPane();

	const create = createGroupCreator({ did, rpc });

	const [name, setName] = createSignal('');
	const [members, setMembers] = createSignal<SignalizedProfile[]>([]);
	const [isPending, setIsPending] = createSignal(false);
	const [error, setError] = createSignal<string>();

	const nameError = () => (name().trim() !== '' ? checkGroupName(name()) : undefined);
	const canSubmit = () => !isPending() && members().length > 0 && checkGroupName(name()) === undefined;

	const submit = async () => {
		if (!canSubmit()) {
			return;
		}

		setIsPending(true);
		setError();

		try {
			const convo = await create({ name: name(), members: members().map((p) => p.did) });
			// In place of both this and the new conversation screen
			router.back();
			router.replace({ kind: ViewKind.CHANNEL, id: convo.id });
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
					Create a group
				</p>

				<Show when={isPending()}>
					<CircularProgress />
				</Show>

				<button onClick={submit} disabled={!canSubmit()} class={/* @once */ Button({ variant: 'primary' })}>
					Create
				</button>
			</div>

			<div class="flex min-h-0 grow flex-col overflow-y-auto">
				<div class="flex shrink-0 flex-col gap-2 px-4 pt-4">
					<label class="flex flex-col gap-2">
						<span class="text-sm font-semibold text-muted-fg">Group name</span>
						<input
							ref={model(name, setName)}
							disabled={isPending()}
							onKeyDown={(ev) => {
								if (ev.key === 'Enter') {
									ev.preventDefault();
									submit();
								}
							}}
							class={/* @once */ Input()}
						/>
					</label>

					<Show when={nameError()}>
						<p class="text-de text-negative">{nameError()}</p>
					</Show>

					<p class="text-de text-muted-fg">People you add get a request, and join once they accept it.</p>

					<Show when={error()}>
						<p class="text-de text-negative">{error()}</p>
					</Show>
				</div>

				<PeoplePicker selected={members()} onChange={setMembers} disabled={isPending()} />
			</div>
		</>
	);
};

export default NewGroupView;
