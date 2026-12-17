import { batch, createRoot, createSignal, getOwner, onCleanup, runWithOwner } from 'solid-js';

import type { ChatBskyConvoDefs } from '@atcute/bluesky';
import { type Client, ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';

import { type SignalizedConvo, getCachedConvo, mergeConvo, mergeConvoMember } from '~/api/stores/convo';

import { makeAbortable } from '~/utils/hooks';

import type { ConvoRefresher } from './convo-refresher';
import type { ChatFirehose, ConvoEvent } from './firehose';

type ChannelEvent = ConvoEvent | MarkReadEvent | AcceptedEvent | LeftEvent;

/** Conversations the viewer has accepted, or ones still waiting for an answer */
export type ChannelListingSource = 'inbox' | 'requests';

interface Page {
	convos: ChatBskyConvoDefs.ConvoView[];
	/** `null` if we've reached the end */
	cursor: string | null;
}

export interface ChannelListingOptions {
	did: Did;
	rpc: Client;
	firehose: ChatFirehose;
	refresher: ConvoRefresher;
	source: ChannelListingSource;
	fetchLimit?: number;
}

export type ChannelListing = ReturnType<typeof createChannelListing>;

export const createChannelListing = ({
	did,
	rpc,
	firehose,
	refresher,
	source,
	fetchLimit = 20,
}: ChannelListingOptions) => {
	const isRequests = source === 'requests';

	return createRoot((destroy) => {
		let init = false;

		const owner = getOwner();
		const [abortable] = makeAbortable();

		/** Loaded channels */
		const [channels, setChannels] = createSignal<SignalizedConvo[]>([]);

		/** Cursor returned from channel listing, `null` if we've reached the end */
		const [cursor, setCursor] = createSignal<string | null>();

		/** Current fetching state */
		const [fetching, setFetching] = createSignal<FetchState>();
		/** Whether the last fetch has failed */
		const [failed, setFailed] = createSignal<FailureState>();

		/** Whether the list has new conversations */
		const [hasNew, setHasNew] = createSignal(false);

		/** Firehose events we haven't processed because we're currently fetching */
		let pendingEvents: ChannelEvent[] | undefined;

		/** Conversations we're looking up, to see if they belong in this list */
		const lookups = new Map<string, symbol>();

		/** Adds a conversation that isn't in this list yet, if it belongs here */
		const lookUp = (channelId: string, belongs?: (convo: SignalizedConvo) => boolean) => {
			const token = Symbol();
			lookups.set(channelId, token);

			refresher.refresh(channelId).then((convo) => {
				// It has been looked up again, or left in the meantime
				if (lookups.get(channelId) !== token) {
					return;
				}

				lookups.delete(channelId);

				if (convo === undefined) {
					// We can't tell, let the user try with a refresh
					setHasNew(true);
				} else if (convo.isRequest === isRequests && (!belongs || belongs(convo))) {
					setChannels((channels) => (channels.includes(convo) ? channels : [convo, ...channels]));
				}
			});
		};

		const isInOtherList = (channelId: string) => {
			const status = getCachedConvo(did, channelId)?.status.peek();
			return status !== undefined && (status === 'request') !== isRequests;
		};

		const processFirehoseEvents = (channels: SignalizedConvo[], events: ChannelEvent[]) => {
			const removedChannels = new Map<string, SignalizedConvo>();

			const remove = (channelId: string) => {
				const convo = channels.find((c) => c.id === channelId);

				lookups.delete(channelId);

				if (convo) {
					channels = channels.filter((c) => c !== convo);
				}

				return convo;
			};

			const moveToTop = (convo: SignalizedConvo) => {
				if (channels[0] !== convo) {
					channels = [convo, ...channels.filter((c) => c !== convo)];
				}
			};

			for (let idx = 0, len = events.length; idx < len; idx++) {
				const event = events[idx];
				const channelId = event.convoId;

				switch (event.$type) {
					case 'mark-read': {
						const convo = channels.find((c) => c.id === channelId);

						if (convo && convo.lastMessage.peek()?.id === event.messageId) {
							convo.unread.value = false;
						}

						break;
					}

					case 'left':
					case 'chat.bsky.convo.defs#logLeaveConvo': {
						const convo = remove(channelId);

						if (convo) {
							removedChannels.set(channelId, convo);
						}

						break;
					}

					case 'accepted':
					case 'chat.bsky.convo.defs#logAcceptConvo': {
						if (isRequests) {
							remove(channelId);
						} else if (!channels.some((c) => c.id === channelId)) {
							const convo = getCachedConvo(did, channelId);

							if (convo) {
								moveToTop(convo);
							} else {
								lookUp(channelId);
							}
						}

						break;
					}

					case 'chat.bsky.convo.defs#logBeginConvo': {
						if (!channels.some((c) => c.id === channelId)) {
							// Direct conversations only go in the inbox once there's a message
							lookUp(channelId, (convo) => isRequests || convo.isGroup);
						}

						break;
					}

					case 'chat.bsky.convo.defs#logCreateMessage': {
						const convo = channels.find((c) => c.id === channelId) ?? removedChannels.get(channelId);

						if (convo) {
							addSender(convo, event);

							convo.lastMessage.value = event.message;
							convo.unread.value = true;

							removedChannels.delete(channelId);
							moveToTop(convo);
						} else if (!isInOtherList(channelId)) {
							lookUp(channelId);
						}

						break;
					}

					case 'chat.bsky.convo.defs#logDeleteMessage': {
						const convo = channels.find((c) => c.id === channelId) ?? removedChannels.get(channelId);

						if (convo && convo.lastMessage.peek()?.id === event.message.id) {
							convo.lastMessage.value = event.message;
						}

						break;
					}

					// The refresher updates the conversation for these
					case 'chat.bsky.convo.defs#logAddMember':
					case 'chat.bsky.convo.defs#logRemoveMember':
					case 'chat.bsky.convo.defs#logMemberJoin':
					case 'chat.bsky.convo.defs#logMemberLeave':
					case 'chat.bsky.convo.defs#logEditGroup':
					case 'chat.bsky.convo.defs#logLockConvo':
					case 'chat.bsky.convo.defs#logLockConvoPermanently':
					case 'chat.bsky.convo.defs#logUnlockConvo':
					case 'chat.bsky.convo.defs#logCreateJoinLink':
					case 'chat.bsky.convo.defs#logEditJoinLink':
					case 'chat.bsky.convo.defs#logEnableJoinLink':
					case 'chat.bsky.convo.defs#logDisableJoinLink':
					case 'chat.bsky.convo.defs#logIncomingJoinRequest':
					case 'chat.bsky.convo.defs#logApproveJoinRequest':
					case 'chat.bsky.convo.defs#logRejectJoinRequest':
					case 'chat.bsky.convo.defs#logWithdrawIncomingJoinRequest':
					case 'chat.bsky.convo.defs#logReadJoinRequests':
						break;

					// Nothing here shows these
					case 'chat.bsky.convo.defs#logMuteConvo':
					case 'chat.bsky.convo.defs#logUnmuteConvo':
					case 'chat.bsky.convo.defs#logReadConvo':
					case 'chat.bsky.convo.defs#logReadMessage':
					case 'chat.bsky.convo.defs#logAddReaction':
					case 'chat.bsky.convo.defs#logRemoveReaction':
					// The viewer's own requests to join, a join link card follows these
					case 'chat.bsky.convo.defs#logOutgoingJoinRequest':
					case 'chat.bsky.convo.defs#logWithdrawOutgoingJoinRequest':
						break;
				}
			}

			return channels;
		};

		/** A group only lists some of its members, make sure we know who sent this */
		const addSender = (
			convo: SignalizedConvo,
			{ message, relatedProfiles }: ChatBskyConvoDefs.LogCreateMessage,
		) => {
			const sender = message.sender.did;
			const recipients = convo.recipients.peek();

			if (sender === did || recipients.some((r) => r.did === sender)) {
				return;
			}

			const profile = relatedProfiles?.find((p) => p.did === sender);
			if (profile) {
				convo.recipients.value = [...recipients, mergeConvoMember(did, profile)];
			}
		};

		const fetchPage = async (signal: AbortSignal, cursor?: string): Promise<Page> => {
			if (isRequests) {
				const data = await ok(
					rpc.get('chat.bsky.convo.listConvoRequests', {
						signal: signal,
						params: { limit: fetchLimit, cursor },
					}),
				);

				// The rest are the viewer's own requests to join a group
				const convos = data.requests.filter((r) => r.$type === 'chat.bsky.convo.defs#convoView');

				return { convos, cursor: (data.requests.length >= fetchLimit && data.cursor) || null };
			}

			const data = await ok(
				rpc.get('chat.bsky.convo.listConvos', {
					signal: signal,
					params: { limit: fetchLimit, cursor, status: 'accepted' },
				}),
			);

			// If we returned less than the limit, then we reached the end
			return { convos: data.convos, cursor: (data.convos.length >= fetchLimit && data.cursor) || null };
		};

		const doInitialLoad = async (refresh = false) => {
			const signal = abortable();

			// Set fetching state
			setFetching(!refresh ? FetchState.INITIAL : FetchState.REFRESH);
			setFailed();

			// Start deferring events from firehose
			pendingEvents = [];

			try {
				const { convos, cursor } = await fetchPage(signal);

				// Stop deferring firehose events
				const events = pendingEvents!;
				pendingEvents = undefined;

				batch(() => {
					const key = Date.now();

					// This is a fresh load, so set this to false
					setHasNew(false);

					setCursor(cursor);

					// Process pending firehose events to completion
					const channels = convos.map((convo) => mergeConvo(did, convo, key));
					const processed = processFirehoseEvents(channels, events);

					setChannels(processed);

					// Reset fetching state
					setFetching();
				});
			} catch (err) {
				// Ignore error if we've been aborted
				if (signal.aborted) {
					return;
				}

				batch(() => {
					setFetching();
					setFailed({ cause: FailureCause.INITIAL, error: err });

					// Process deferred events
					if (pendingEvents !== undefined) {
						const events = pendingEvents;
						pendingEvents = undefined;

						setChannels((existing) => processFirehoseEvents(existing, events));
					}
				});
			}
		};

		const doLoadDownwards = async () => {
			const curs = cursor();

			// We've never managed to load this list, start over
			if (curs === undefined && fetching() === undefined) {
				return doInitialLoad();
			}

			// Don't fetch if:
			// - We don't have a cursor (`null` if we've reached the end)
			// - We're currently fetching something else
			if (curs == null || fetching() !== undefined) {
				return;
			}

			const signal = abortable();

			// Set fetching state
			setFetching(FetchState.DOWNWARDS);
			setFailed();

			// Defer firehose events, in case anything happens to these.
			pendingEvents = [];

			try {
				const { convos, cursor } = await fetchPage(signal, curs);

				// Stop deferring firehose events
				const events = pendingEvents!;
				pendingEvents = undefined;

				batch(() => {
					const key = Date.now();

					setCursor(cursor);

					// Concatenate to existing list, and process deferred events
					const channels = convos.map((convo) => mergeConvo(did, convo, key));

					setChannels((existing) => {
						// Some might already be here because something happened in them
						const added = channels.filter((convo) => !existing.includes(convo));
						return processFirehoseEvents([...existing, ...added], events);
					});

					// Reset fetching state
					setFetching();
				});
			} catch (err) {
				// Ignore error if we've been aborted
				if (signal.aborted) {
					return;
				}

				batch(() => {
					setFetching();
					setFailed({ cause: FailureCause.DOWNWARDS, error: err });

					// Process deferred events
					if (pendingEvents !== undefined) {
						const events = pendingEvents;
						pendingEvents = undefined;

						setChannels((existing) => processFirehoseEvents(existing, events));
					}
				});
			}
		};

		return {
			channels,

			hasNew,
			cursor,
			fetching,
			failed,

			doRefresh() {
				doInitialLoad(true);
			},
			doLoadDownwards,

			mount() {
				if (!init) {
					init = true;

					doInitialLoad();

					runWithOwner(owner, () => {
						const { emitter } = firehose;

						const handle = (event: ChannelEvent) => {
							if (pendingEvents) {
								pendingEvents.push(event);
								return;
							}

							setChannels((channels) => processFirehoseEvents(channels, [event]));
						};

						onCleanup(emitter.on('event', handle));
						onCleanup(emitter.on('accepted', (convoId) => handle({ $type: 'accepted', convoId })));
						onCleanup(emitter.on('left', (convoId) => handle({ $type: 'left', convoId })));
						onCleanup(
							emitter.on('read', (convoId, messageId) => {
								handle({ $type: 'mark-read', convoId, messageId });
							}),
						);
					});
				}
			},
			destroy,
		};
	}, null);
};

/** Used to hold mark-read attempts if the firehose is being deferred */
export interface MarkReadEvent {
	$type: 'mark-read';
	convoId: string;
	messageId: string;
}

/** The viewer accepted a conversation from here */
export interface AcceptedEvent {
	$type: 'accepted';
	convoId: string;
}

/** The viewer left a conversation from here */
export interface LeftEvent {
	$type: 'left';
	convoId: string;
}

export const enum FetchState {
	/** Currently fetching the initial channel listing */
	INITIAL,
	/** Currently fetching subsequent channel listing */
	DOWNWARDS,
	/** Currently refreshing the channel listing (initial load) */
	REFRESH,
}

export const enum FailureCause {
	/** Failure came from fetching the initial channel listing */
	INITIAL,
	/** Failure came from fetching subsequent channel listing */
	DOWNWARDS,
	/** Failure came from refreshing the channel listing (initial load) */
	REFRESH,
}

export interface FailureState {
	cause: FailureCause;
	error: unknown;
}
