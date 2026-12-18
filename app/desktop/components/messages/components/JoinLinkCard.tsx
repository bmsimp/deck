import { Match, Show, Switch, createSignal, onCleanup } from 'solid-js';

import type { ChatBskyEmbedJoinLink } from '@atcute/bluesky';

import { describeGroupError } from '~/desktop/lib/messages/groups';
import {
	type JoinLinkPreview,
	type JoinLinkState,
	getJoinLinkPreview,
	getJoinLinkState,
	requestToJoin,
	withdrawJoinRequest,
} from '~/desktop/lib/messages/join-links';

import { Button } from '~/com/primitives/button';

import PeopleIcon from '~/com/icons/baseline-people';

import { useChatPane } from '../contexts/chat';
import { ViewKind } from '../contexts/router';
import { formatMemberCount } from '../utils/chat';

export interface JoinLinkCardProps {
	/** Expected to be static */
	embed: ChatBskyEmbedJoinLink.View;
}

/** What happens to the viewer's own request to join, here or in another app */
const OWN_REQUEST_EVENTS = new Set<string>([
	'chat.bsky.convo.defs#logOutgoingJoinRequest',
	'chat.bsky.convo.defs#logWithdrawOutgoingJoinRequest',
	'chat.bsky.convo.defs#logApproveJoinRequest',
	'chat.bsky.convo.defs#logRejectJoinRequest',
	'chat.bsky.convo.defs#logBeginConvo',
]);

/** An invite to a group */
const JoinLinkCard = ({ embed }: JoinLinkCardProps) => {
	const { did, rpc, firehose, router } = useChatPane();
	const context = { did, rpc };

	const code = embed.joinLinkPreview.code;

	// The message only has what the link led to when it was loaded
	const [preview, setPreview] = createSignal<JoinLinkPreview>(embed.joinLinkPreview);
	const [isPending, setIsPending] = createSignal(false);
	const [error, setError] = createSignal<string>();

	const state = () => getJoinLinkState(preview());

	const asKind = <K extends JoinLinkState['kind']>(kind: K) => {
		return () => {
			const current = state();
			return current.kind === kind ? (current as Extract<JoinLinkState, { kind: K }>) : undefined;
		};
	};

	const open = asKind('open');
	const pending = asKind('pending');
	const member = asKind('member');

	const reload = async () => {
		try {
			setPreview(await getJoinLinkPreview(context, code));
		} catch {
			// Keep showing what we had
		}
	};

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

	const join = () => {
		run(async () => {
			const result = await requestToJoin(context, code);

			if (result.status === 'joined' && result.convo) {
				router.to({ kind: ViewKind.CHANNEL, id: result.convo.id });
			}

			await reload();
		});
	};

	const withdraw = (convoId: string) => {
		run(async () => {
			await withdrawJoinRequest(context, convoId);
			await reload();
		});
	};

	onCleanup(
		firehose.emitter.on('event', (event) => {
			const current = state();

			if ('convoId' in current && event.convoId === current.convoId && OWN_REQUEST_EVENTS.has(event.$type!)) {
				reload();
			}
		}),
	);

	return (
		<div class="flex flex-col gap-3 rounded-md border border-divider bg-background p-3 text-primary">
			<div class="flex items-center gap-3">
				<div class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary/30 text-lg">
					<PeopleIcon />
				</div>

				<div class="min-w-0 text-sm">
					{(() => {
						const view = preview();

						if (view.$type === 'chat.bsky.group.defs#joinLinkPreviewView') {
							const owner = view.owner;

							return (
								<>
									<p class="overflow-hidden text-ellipsis whitespace-nowrap font-bold">{view.name}</p>
									<p class="break-words text-de text-muted-fg">
										{`${formatMemberCount(view.memberCount)} · Owned by ${owner.displayName || '@' + owner.handle}`}
									</p>
								</>
							);
						}

						return (
							<>
								<p class="overflow-hidden text-ellipsis whitespace-nowrap font-bold">Group invite</p>
								<p class="break-words text-de text-muted-fg">
									{view.$type === 'chat.bsky.group.defs#disabledJoinLinkPreviewView'
										? `This invite link is turned off`
										: `This invite link doesn't work anymore`}
								</p>
							</>
						);
					})()}
				</div>
			</div>

			<Switch>
				<Match when={open()}>
					{(view) => (
						<button
							disabled={isPending()}
							onClick={join}
							class={/* @once */ Button({ variant: 'primary', size: 'xs' })}
						>
							{view().action}
						</button>
					)}
				</Match>

				<Match when={pending()}>
					{(view) => (
						<div class="flex items-center justify-between gap-3">
							<p class="text-de text-muted-fg">Waiting for the owner to let you in</p>
							<button
								disabled={isPending()}
								onClick={() => withdraw(view().convoId)}
								class={/* @once */ Button({ variant: 'outline', size: 'xs' })}
							>
								Withdraw
							</button>
						</div>
					)}
				</Match>

				<Match when={member()}>
					{(view) => (
						<button
							onClick={() => router.to({ kind: ViewKind.CHANNEL, id: view().convoId })}
							class={/* @once */ Button({ variant: 'outline', size: 'xs' })}
						>
							Open group
						</button>
					)}
				</Match>
			</Switch>

			<Show when={error()}>
				<p class="text-de text-negative">{error()}</p>
			</Show>
		</div>
	);
};

export default JoinLinkCard;
