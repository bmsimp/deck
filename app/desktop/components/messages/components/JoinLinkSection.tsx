import { Show, createSignal, onCleanup } from 'solid-js';

import type { SignalizedConvo } from '~/api/stores/convo';

import { describeGroupError } from '~/desktop/lib/messages/groups';
import {
	type JoinLinkSettings,
	type JoinRule,
	createJoinLink,
	editJoinLink,
	formatJoinRequestCount,
	getJoinLinkUrl,
	setJoinLinkEnabled,
} from '~/desktop/lib/messages/join-links';

import { Button } from '~/com/primitives/button';
import { Input } from '~/com/primitives/input';

import Checkbox from '~/com/components/inputs/Checkbox';
import SelectInput, { type SelectItem } from '~/com/components/inputs/SelectInput';

import { useChatPane } from '../contexts/chat';
import { ViewKind } from '../contexts/router';

export interface JoinLinkSectionProps {
	/** Expected to be static */
	convo: SignalizedConvo;
}

const JOIN_RULES: SelectItem<JoinRule>[] = [
	{ value: 'anyone', label: 'Anyone with the link' },
	{ value: 'followedByOwner', label: 'Only people you follow' },
];

/** The owner's invite link, and the people waiting to be let in */
const JoinLinkSection = ({ convo }: JoinLinkSectionProps) => {
	const { rpc, router } = useChatPane();
	const context = { rpc, convo };

	const [isPending, setIsPending] = createSignal(false);
	const [error, setError] = createSignal<string>();
	const [copied, setCopied] = createSignal(false);

	// What a new link starts with
	const [draft, setDraft] = createSignal<JoinLinkSettings>({ joinRule: 'anyone', requireApproval: false });
	// A change on its way to the server, shown until it's done so a failed one goes back
	const [changing, setChanging] = createSignal<Partial<JoinLinkSettings>>({});

	const link = () => convo.group?.joinLink;
	const isEnabled = () => link()?.enabledStatus === 'enabled';
	const settings = (): JoinLinkSettings => {
		const current = link();
		return current
			? { joinRule: current.joinRule, requireApproval: current.requireApproval, ...changing() }
			: draft();
	};
	// Nobody can join a locked group, and its owner can't change it
	const isLocked = () => convo.lockStatus !== 'unlocked';

	let copiedTimeout: ReturnType<typeof setTimeout> | undefined;
	onCleanup(() => clearTimeout(copiedTimeout));

	const run = async (action: () => Promise<void>) => {
		setIsPending(true);
		setError();

		try {
			await action();
		} catch (err) {
			setError(describeGroupError(err));
		} finally {
			setIsPending(false);
		}
	};

	const change = (next: Partial<JoinLinkSettings>) => {
		if (link()) {
			setChanging(next);
			run(() => editJoinLink(context, next)).finally(() => setChanging({}));
		} else {
			setDraft({ ...draft(), ...next });
		}
	};

	const copy = async (url: string) => {
		try {
			await navigator.clipboard.writeText(url);

			setCopied(true);
			clearTimeout(copiedTimeout);
			copiedTimeout = setTimeout(() => setCopied(false), 2_000);
		} catch {
			setError(`Couldn't copy the link, select it and copy it yourself.`);
		}
	};

	return (
		<div class="flex shrink-0 flex-col gap-3 border-b border-divider p-4">
			<p class="text-sm font-semibold text-muted-fg">Invite link</p>

			<Show when={isLocked()}>
				<p class="text-sm">Nobody can join while the group is locked.</p>
			</Show>

			<Show
				when={!isLocked() && link()}
				fallback={
					<Show when={!isLocked()}>
						<p class="text-sm">People can join this group through a link you share.</p>
					</Show>
				}
			>
				{(link) => (
					<Show
						when={isEnabled()}
						fallback={<p class="text-sm">The invite link is turned off, so nobody can use it to join.</p>}
					>
						<div class="flex gap-2">
							<input
								readOnly
								value={getJoinLinkUrl(link().code)}
								onFocus={(ev) => ev.currentTarget.select()}
								aria-label="Invite link"
								class={/* @once */ Input()}
							/>
							<button
								onClick={() => copy(getJoinLinkUrl(link().code))}
								class={/* @once */ Button({ variant: 'outline' })}
							>
								{copied() ? `Copied` : `Copy`}
							</button>
						</div>
					</Show>
				)}
			</Show>

			<Show when={!isLocked()}>
				<label class="flex items-center justify-between gap-3 text-sm">
					<span>Who can join</span>
					<SelectInput<JoinRule>
						value={settings().joinRule}
						disabled={isPending()}
						options={JOIN_RULES}
						onChange={(next) => change({ joinRule: next })}
					/>
				</label>

				<label class="flex items-center justify-between gap-3 text-sm">
					<span>Approve each person before they join</span>
					<Checkbox
						checked={settings().requireApproval}
						disabled={isPending()}
						onChange={(ev) => change({ requireApproval: ev.currentTarget.checked })}
					/>
				</label>

				<div class="flex flex-wrap gap-2">
					<Show
						when={link()}
						fallback={
							<button
								disabled={isPending()}
								onClick={() => run(() => createJoinLink(context, draft()))}
								class={/* @once */ Button({ variant: 'primary' })}
							>
								Create invite link
							</button>
						}
					>
						<button
							disabled={isPending()}
							onClick={() => run(() => setJoinLinkEnabled(context, !isEnabled()))}
							class={/* @once */ Button({ variant: 'outline' })}
						>
							{isEnabled() ? `Turn off link` : `Turn on link`}
						</button>
					</Show>
				</div>
			</Show>

			<Show when={!isLocked() && (link() || formatJoinRequestCount(convo))}>
				<button
					onClick={() => router.to({ kind: ViewKind.JOIN_REQUESTS, id: convo.id })}
					class={/* @once */ Button({ variant: 'outline', class: 'self-start' })}
				>
					Join requests
					<Show when={formatJoinRequestCount(convo)}>
						{(count) => (
							<span class="ml-2 rounded-full bg-accent px-1.5 text-de font-bold text-accent-fg">
								{count()}
							</span>
						)}
					</Show>
				</button>
			</Show>

			<Show when={error()}>
				<p class="text-de text-negative">{error()}</p>
			</Show>
		</div>
	);
};

export default JoinLinkSection;
