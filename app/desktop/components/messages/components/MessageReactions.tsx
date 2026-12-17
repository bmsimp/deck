import { For, Show, createMemo } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import type { ChannelMessage } from '~/desktop/lib/messages/channel';
import { groupReactions } from '~/desktop/lib/messages/reactions';

import { useChannel } from '../contexts/channel';
import { findMember, getChatName } from '../utils/chat';

export interface MessageReactionsProps {
	/** Expected to be static */
	item: ChannelMessage;
	/** Expected to be static */
	onReact: (value: string) => void;
	class?: string;
}

const MessageReactions = (props: MessageReactionsProps) => {
	const { canSend, channel, convo } = useChannel();

	const { item, onReact } = props;

	const groups = createMemo(() => groupReactions(channel.getReactions(item)));

	const getName = (did: Did) => {
		if (did === convo.uid) {
			return `You`;
		}

		const profile = channel.getProfile(did) ?? findMember(convo, did);
		return profile ? getChatName(profile) : `Someone`;
	};

	return (
		<Show when={groups().size !== 0}>
			<div class={`mt-1.5 flex flex-wrap gap-1 ${props.class ?? ``}`}>
				<For each={[...groups().keys()]}>
					{(value) => {
						// It can be gone for a moment before this gets removed
						const senders = () => groups().get(value) ?? [];
						const isOwn = () => senders().includes(convo.uid);
						const label = () => `${senders().map(getName).join(`, `)} reacted with ${value}`;

						return (
							<button
								title={label()}
								aria-label={label()}
								aria-pressed={isOwn()}
								disabled={!canSend()}
								onClick={() => onReact(value)}
								class={
									`flex h-6 items-center gap-1 rounded-full border px-2 text-xs outline-2 -outline-offset-1 outline-primary focus-visible:outline` +
									(isOwn() ? ` border-accent bg-accent/20` : ` border-divider bg-secondary/30`) +
									(canSend() ? ` hover:bg-secondary/40` : ``)
								}
							>
								<span>{value}</span>
								{senders().length > 1 && <span class="font-medium">{senders().length}</span>}
							</button>
						);
					}}
				</For>
			</div>
		</Show>
	);
};

export default MessageReactions;
