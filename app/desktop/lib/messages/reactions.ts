import { batch } from 'solid-js';

import type { ChatBskyConvoDefs } from '@atcute/bluesky';
import { type Client, ClientResponseError, ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';

import { type Signal, signal } from '~/utils/signals';

type MessageView = ChatBskyConvoDefs.MessageView;
type ReactionView = ChatBskyConvoDefs.ReactionView;

interface ReactionState {
	/** What the server last told us */
	saved: Signal<ReactionView[]>;
	/** Changes the viewer made that aren't saved yet: what to add, or `null` to remove it */
	pending: Signal<ReadonlyMap<string, ReactionView | null>>;
	/** Why the viewer's last change couldn't be saved */
	error: Signal<string | undefined>;
}

export interface ReactionsOptions {
	channelId: string;
	did: Did;
	rpc: Client;
}

/** Keeps track of who reacted to the messages in a conversation */
export const createReactions = ({ channelId, did, rpc }: ReactionsOptions) => {
	const states = new WeakMap<MessageView, ReactionState>();

	const getState = (message: MessageView): ReactionState => {
		let state = states.get(message);
		if (!state) {
			state = {
				saved: signal(message.reactions ?? []),
				pending: signal<ReadonlyMap<string, ReactionView | null>>(new Map()),
				error: signal<string | undefined>(undefined),
			};

			states.set(message, state);
		}

		return state;
	};

	const isOwn = (reaction: ReactionView, value: string) => {
		return reaction.sender.did === did && reaction.value === value;
	};

	const applyChange = (reactions: ReactionView[], value: string, change: ReactionView | null) => {
		if (change === null) {
			return reactions.filter((r) => !isOwn(r, value));
		}

		return reactions.some((r) => isOwn(r, value)) ? reactions : [...reactions, change];
	};

	return {
		get(message: MessageView): ReactionView[] {
			const { saved, pending } = getState(message);

			return [...pending.value].reduce(
				(reactions, [value, change]) => applyChange(reactions, value, change),
				saved.value,
			);
		},

		getError: (message: MessageView): string | undefined => getState(message).error.value,

		/** The server told us what the reactions are now */
		receive(message: MessageView, reactions: ReactionView[]): void {
			getState(message).saved.value = reactions;
		},

		/** Adds the viewer's reaction, or removes it if it's already there */
		async toggle(message: MessageView, value: string): Promise<void> {
			const { saved, pending, error } = getState(message);

			if (pending.peek().has(value)) {
				return;
			}

			const change = saved.peek().some((r) => isOwn(r, value))
				? null
				: { value, sender: { did }, createdAt: new Date().toISOString() };

			const settle = () => {
				const next = new Map(pending.peek());
				next.delete(value);
				pending.value = next;
			};

			batch(() => {
				error.value = undefined;
				pending.value = new Map(pending.peek()).set(value, change);
			});

			try {
				const input = { convoId: channelId, messageId: message.id, value };

				if (change) {
					await ok(rpc.post('chat.bsky.convo.addReaction', { input }));
				} else {
					await ok(rpc.post('chat.bsky.convo.removeReaction', { input }));
				}
			} catch (err) {
				batch(() => {
					error.value = describeError(err);
					settle();
				});

				return;
			}

			batch(() => {
				saved.value = applyChange(saved.peek(), value, change);
				settle();
			});
		},
	};
};

/** Who used each emoji, in the order they were first used */
export const groupReactions = (reactions: ReactionView[]): Map<string, Did[]> => {
	const groups = new Map<string, Did[]>();

	for (const { value, sender } of reactions) {
		const senders = groups.get(value);

		if (senders) {
			senders.push(sender.did);
		} else {
			groups.set(value, [sender.did]);
		}
	}

	return groups;
};

/** Explains why a reaction couldn't be changed */
const describeError = (err: unknown): string => {
	switch (err instanceof ClientResponseError && err.error) {
		case 'ReactionLimitReached':
			return `You can't add more reactions to this message.`;
		case 'ReactionMessageDeleted':
			return `This message was deleted.`;
		case 'ReactionNotAllowed':
			return `You can't react to this message.`;
		case 'ReactionInvalidValue':
			return `You can't react with that emoji.`;
	}

	return `Couldn't change your reaction, try again.`;
};
