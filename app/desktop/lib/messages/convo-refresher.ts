import { batch } from 'solid-js';

import type { ChatBskyConvoDefs } from '@atcute/bluesky';
import { type Client, ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';

import { type SignalizedConvo, getCachedConvo, mergeConvo } from '~/api/stores/convo';

import type { ChatFirehose } from './firehose';

export interface ConvoRefresherOptions {
	did: Did;
	rpc: Client;
	firehose: ChatFirehose;
}

export type ConvoRefresher = ReturnType<typeof createConvoRefresher>;

/** Keeps the conversations we've loaded up to date with changes that the log doesn't spell out. */
export const createConvoRefresher = ({ did, rpc, firehose }: ConvoRefresherOptions) => {
	type Refresh = Promise<SignalizedConvo | undefined>;

	/** Refreshes that haven't been sent yet, these can be shared */
	const queued = new Map<string, Refresh>();
	/** Last refresh asked for, until it's done */
	const newest = new Map<string, Refresh>();

	/** Last message the viewer read from here */
	const lastRead = new Map<string, string>();

	const controller = new AbortController();

	const merge = (view: ChatBskyConvoDefs.ConvoView): SignalizedConvo => {
		const cached = getCachedConvo(did, view.id);
		const message = cached?.lastMessage.peek();
		const unread = cached?.unread.peek();

		return batch(() => {
			const convo = mergeConvo(did, view);

			if (message && view.lastMessage && message.rev > view.lastMessage.rev) {
				// Another message arrived while we were waiting for this
				convo.lastMessage.value = message;
				convo.unread.value = unread!;
			} else if (view.lastMessage && view.lastMessage.id === lastRead.get(view.id)) {
				// The server might not know yet that it has been read
				convo.unread.value = false;
			}

			return convo;
		});
	};

	/** Fetches a conversation again, resolves to nothing if that fails. */
	const refresh = (convoId: string): Refresh => {
		const existing = queued.get(convoId);
		if (existing) {
			return existing;
		}

		// One poll can bring several events for the same conversation, so wait for
		// the rest of them before sending this.
		const promise: Refresh = Promise.resolve().then(async () => {
			queued.delete(convoId);

			let view: ChatBskyConvoDefs.ConvoView | undefined;

			try {
				const data = await ok(
					rpc.get('chat.bsky.convo.getConvo', { signal: controller.signal, params: { convoId } }),
				);

				view = data.convo;
			} catch {}

			if (newest.get(convoId) !== promise) {
				// What we have is older than what has been asked for since
				return newest.get(convoId) ?? getCachedConvo(did, convoId);
			}

			newest.delete(convoId);
			return view && merge(view);
		});

		queued.set(convoId, promise);
		newest.set(convoId, promise);

		return promise;
	};

	const markAccepted = (convoId: string, rev?: string) => {
		getCachedConvo(did, convoId)?.markAccepted(rev);
	};

	const markLeft = (convoId: string) => {
		const convo = getCachedConvo(did, convoId);

		if (convo) {
			// It could come back as either a request or an accepted conversation
			convo.status.value = undefined;
		}
	};

	const cleanups = [
		firehose.emitter.on('accepted', (convoId) => markAccepted(convoId)),
		firehose.emitter.on('left', markLeft),
		firehose.emitter.on('read', (convoId, messageId) => void lastRead.set(convoId, messageId)),
		firehose.emitter.on('event', (event) => {
			switch (event.$type) {
				case 'chat.bsky.convo.defs#logAcceptConvo': {
					markAccepted(event.convoId, event.rev);
					break;
				}

				case 'chat.bsky.convo.defs#logLeaveConvo': {
					markLeft(event.convoId);
					break;
				}

				case 'chat.bsky.convo.defs#logAddMember':
				case 'chat.bsky.convo.defs#logRemoveMember':
				case 'chat.bsky.convo.defs#logMemberJoin':
				case 'chat.bsky.convo.defs#logMemberLeave':
				case 'chat.bsky.convo.defs#logEditGroup':
				case 'chat.bsky.convo.defs#logLockConvo':
				case 'chat.bsky.convo.defs#logLockConvoPermanently':
				case 'chat.bsky.convo.defs#logUnlockConvo':
				// The owner's join link and how many people are waiting to be let in
				case 'chat.bsky.convo.defs#logCreateJoinLink':
				case 'chat.bsky.convo.defs#logEditJoinLink':
				case 'chat.bsky.convo.defs#logEnableJoinLink':
				case 'chat.bsky.convo.defs#logDisableJoinLink':
				case 'chat.bsky.convo.defs#logIncomingJoinRequest':
				case 'chat.bsky.convo.defs#logApproveJoinRequest':
				case 'chat.bsky.convo.defs#logRejectJoinRequest':
				case 'chat.bsky.convo.defs#logWithdrawIncomingJoinRequest':
				case 'chat.bsky.convo.defs#logReadJoinRequests': {
					if (getCachedConvo(did, event.convoId)) {
						refresh(event.convoId);
					}

					break;
				}
			}
		}),
	];

	return {
		refresh,
		destroy() {
			controller.abort();
			cleanups.forEach((cleanup) => cleanup());
		},
	};
};
