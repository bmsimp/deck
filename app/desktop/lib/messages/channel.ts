import {
	type Accessor,
	batch,
	createMemo,
	createRoot,
	createSignal,
	getOwner,
	onCleanup,
	onMount,
	runWithOwner,
	untrack,
} from 'solid-js';

import type { ChatBskyActorDefs, ChatBskyConvoDefs } from '@atcute/bluesky';
import { type Client, ClientResponseError, ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import * as TID from '@atcute/tid';

import { type PreliminaryRichText, finalizeRt, getRtText } from '~/api/richtext/composer';
import { getCachedConvo, mergeConvoMember } from '~/api/stores/convo';
import type { SignalizedProfile } from '~/api/stores/profiles';

import { makeAbortable } from '~/utils/hooks';
import { assert } from '~/utils/misc';

import type { ChatFirehose, ConvoEvent } from './firehose';
import { createReactions } from './reactions';

type MessageView = ChatBskyConvoDefs.MessageView;
type SystemMessageView = ChatBskyConvoDefs.SystemMessageView;

export interface ChannelMessage extends ChatBskyConvoDefs.MessageView {
	$failure?: {
		/** The message it replies to doesn't exist anymore, retrying sends it without the reply */
		isReplyTargetGone: boolean;
		retry(): void;
		remove(): void;
	};
}

/** A message someone sent, or a note about something that happened in the group */
export type ChannelEvent = ChannelMessage | SystemMessageView;

export const isSystemMessage = (item: ChannelEvent): item is SystemMessageView => {
	return item.$type === 'chat.bsky.convo.defs#systemMessageView';
};

type ShownType = 'chat.bsky.convo.defs#messageView' | 'chat.bsky.convo.defs#systemMessageView';

const isShown = <T extends { $type: string }>(item: T): item is Extract<T, { $type: ShownType }> => {
	return (
		item.$type === 'chat.bsky.convo.defs#messageView' ||
		item.$type === 'chat.bsky.convo.defs#systemMessageView'
	);
};

export interface ChannelOptions {
	channelId: string;
	did: Did;
	rpc: Client;
	firehose: ChatFirehose;
	fetchLimit?: number;
}

export type Channel = ReturnType<typeof createChannel>;

export interface RawMessage {
	richtext: PreliminaryRichText;
	/** Message that this one replies to */
	replyTo?: MessageView;
}

const MAX_MESSAGE_HISTORY = 150;

export const createChannel = ({ channelId, did, firehose, rpc, fetchLimit = 50 }: ChannelOptions) => {
	return createRoot((destroy) => {
		let init = false;

		const owner = getOwner();
		const [abortable] = makeAbortable();

		const sentMessages = new Map<string, ChannelMessage>();
		const reactions = createReactions({ channelId, did, rpc });

		/** Loaded messages */
		const [messages, setMessages] = createSignal<ChannelEvent[]>([]);

		/** Messages deleted since this was opened, replies to them still carry what they said */
		const [deletedIds, setDeletedIds] = createSignal<ReadonlySet<string>>(new Set());

		/** People who wrote these messages, or are mentioned by system messages */
		const [people, setPeople] = createSignal<ReadonlyMap<Did, SignalizedProfile>>(new Map());

		const addPeople = (profiles: ChatBskyActorDefs.ProfileViewBasic[] | undefined) => {
			if (profiles?.length) {
				setPeople((people) => {
					return new Map([...people, ...profiles.map((p) => [p.did, mergeConvoMember(did, p)] as const)]);
				});
			}
		};

		/** Oldest revision currently stored, `null` if we've reached the end */
		const [oldestRev, setOldestRev] = createSignal<string | null>();

		/** Current fetching state */
		const [fetching, setFetching] = createSignal<FetchState>();
		/** Whether the last fetch has failed */
		const [failed, setFailed] = createSignal(false);

		/** Array of registered views */
		const atBottoms: Accessor<boolean>[] = [];

		/** Newest revision in the initial history, events up to it are already part of that */
		let loadedRev: string | undefined;

		/** Firehose events we haven't processed because we're currently fetching */
		let pendingEvents: ConvoEvent[] | undefined;

		const processFirehoseEvents = (messages: ChannelEvent[], events: ConvoEvent[]) => {
			let addition = false;

			// The history can already have what an event is about to add, if it was
			// fetched after that happened.
			const isLoaded = (id: string) => messages.some((m) => m.id === id);

			for (let idx = 0, len = events.length; idx < len; idx++) {
				const event = events[idx];
				const type = event.$type;

				if (loadedRev !== undefined && event.rev <= loadedRev) {
					continue;
				}

				if (type === 'chat.bsky.convo.defs#logCreateMessage') {
					const message = event.message;

					addPeople(event.relatedProfiles);

					if (message.$type === 'chat.bsky.convo.defs#messageView' && !isLoaded(message.id)) {
						// Check if this is a message we sent from here.
						const placebo = message.sender.did === did ? sentMessages.get(message.id) : undefined;

						addition = true;

						if (placebo !== undefined) {
							// If so, replace the fake message with this real one.
							messages = messages.toSpliced(messages.lastIndexOf(placebo), 1, message);
						} else {
							messages = messages.concat(message);
						}
					}
				} else if (type === 'chat.bsky.convo.defs#logDeleteMessage') {
					// Can be expensive, but it's also somewhat rare, message can't be
					// unsent, only deleted from your view.
					const message = event.message;
					const id = message.id;

					setDeletedIds((ids) => new Set(ids).add(id));

					for (let j = 0, jl = messages.length; j < jl; j++) {
						const x = messages[j];

						if (x.id === id) {
							messages = messages.toSpliced(j, 1);
							break;
						}
					}
				} else if (
					type === 'chat.bsky.convo.defs#logAddReaction' ||
					type === 'chat.bsky.convo.defs#logRemoveReaction'
				) {
					const updated = event.message;
					const message = messages.find((m) => m.id === updated.id);

					addPeople(event.relatedProfiles);

					if (message && !isSystemMessage(message) && updated.$type === 'chat.bsky.convo.defs#messageView') {
						reactions.receive(message, updated.reactions ?? []);
					}
				} else if (
					type === 'chat.bsky.convo.defs#logAddMember' ||
					type === 'chat.bsky.convo.defs#logRemoveMember' ||
					type === 'chat.bsky.convo.defs#logMemberJoin' ||
					type === 'chat.bsky.convo.defs#logMemberLeave' ||
					type === 'chat.bsky.convo.defs#logLockConvo' ||
					type === 'chat.bsky.convo.defs#logLockConvoPermanently' ||
					type === 'chat.bsky.convo.defs#logUnlockConvo' ||
					type === 'chat.bsky.convo.defs#logEditGroup' ||
					type === 'chat.bsky.convo.defs#logCreateJoinLink' ||
					type === 'chat.bsky.convo.defs#logEditJoinLink' ||
					type === 'chat.bsky.convo.defs#logEnableJoinLink' ||
					type === 'chat.bsky.convo.defs#logDisableJoinLink'
				) {
					if ('relatedProfiles' in event) {
						addPeople(event.relatedProfiles);
					}

					if (!isLoaded(event.message.id)) {
						addition = true;
						messages = messages.concat({
							...event.message,
							$type: 'chat.bsky.convo.defs#systemMessageView',
						});
					}
				}
			}

			// Trim message history if it's getting too long.
			if (addition && messages.length > MAX_MESSAGE_HISTORY) {
				if (atBottoms.length === 0 || untrack(() => atBottoms.every((fn) => fn()))) {
					messages = messages.slice(-fetchLimit);
					setOldestRev(messages[0].rev!);
				}
			}

			return messages;
		};

		const doInitialLoad = async () => {
			const signal = abortable();

			// setMessages([]);
			// setOldestRev(undefined);

			// Set fetching state
			setFetching(FetchState.INITIAL);

			// Start deferring events from firehose
			pendingEvents = [];

			try {
				const data = await ok(
					rpc.get('chat.bsky.convo.getMessages', {
						signal: signal,
						params: {
							convoId: channelId,
							limit: fetchLimit,
						},
					}),
				);

				const messages = data.messages.reverse();

				// Stop deferring firehose events
				const events = pendingEvents!;
				pendingEvents = undefined;

				batch(() => {
					// If we get `undefined` here, we're at the end.
					setOldestRev(data.cursor ?? null);

					addPeople(data.relatedProfiles);

					loadedRev = messages.at(-1)?.rev;
					setMessages(processFirehoseEvents(messages.filter(isShown), events));

					// Reset fetching state
					setFetching();
				});
			} catch (err) {
				// Ignore error if we've been aborted
				if (signal.aborted) {
					return;
				}

				// @todo: do something with `err`
				setFetching();
				setFailed(true);

				// Process deferred events
				if (pendingEvents !== undefined) {
					const events = pendingEvents;
					pendingEvents = undefined;

					setMessages((existing) => processFirehoseEvents(existing, events));
				}
			}
		};

		const doLoadUpwards = async () => {
			const cursor = oldestRev();

			// Don't fetch if:
			// - We don't have a cursor (`null` if we've already reached the end)
			// - We're currently fetching something else
			if (cursor == null || fetching() !== undefined) {
				return;
			}

			const signal = abortable();

			// Set fetching state
			setFetching(FetchState.UPWARDS);

			// Defer firehose events, in case deletions happens upwards
			pendingEvents = [];

			try {
				const data = await ok(
					rpc.get('chat.bsky.convo.getMessages', {
						signal: signal,
						params: {
							convoId: channelId,
							limit: fetchLimit,
							cursor: cursor,
						},
					}),
				);

				const messages = data.messages.reverse();
				const filtered = messages.filter(isShown);

				// Stop deferring firehose events
				const events = pendingEvents!;
				pendingEvents = undefined;

				batch(() => {
					// If we get `undefined` here, we're at the end.
					setOldestRev(data.cursor ?? null);

					addPeople(data.relatedProfiles);

					// Concatenate to existing message history, and process deferred events
					setMessages((existing) => processFirehoseEvents([...filtered, ...existing], events));

					// Reset fetching state
					setFetching();
				});
			} catch (err) {
				// Ignore error if we've been aborted
				if (signal.aborted) {
					return;
				}

				// @todo: do something with `err`
				setFetching();
				setFailed(true);

				// Process deferred events
				if (pendingEvents !== undefined) {
					const events = pendingEvents;
					pendingEvents = undefined;

					setMessages((existing) => processFirehoseEvents(existing, events));
				}
			}
		};

		const sendMessage = async (raw: RawMessage) => {
			const canPlaceholder = untrack(fetching) !== FetchState.INITIAL;

			// Create a fake message to put on the array
			// We can check that it's fake by making `rev` be an empty string
			const placebo: ChannelMessage = {
				id: TID.now(),
				rev: '',
				sender: { did },
				sentAt: new Date().toISOString(),
				text: getRtText(raw.richtext),
				replyTo: raw.replyTo && { ...raw.replyTo, $type: 'chat.bsky.convo.defs#messageView' },
			};

			// Don't do placeholders if we're still retrieving the initial history
			if (canPlaceholder) {
				setMessages(($messages) => $messages.concat(placebo));
			}

			try {
				// Resolve the richtext, and send the message
				const rt = await finalizeRt(did, raw.richtext);

				const data = await ok(
					rpc.post('chat.bsky.convo.sendMessage', {
						input: {
							convoId: channelId,
							message: {
								text: rt.text,
								facets: rt.facets,
								replyTo: raw.replyTo && { messageId: raw.replyTo.id },
							},
						},
					}),
				);

				if (canPlaceholder) {
					// Assign the fake message to the actual message ID so it'd be swapped
					sentMessages.set(data.id, placebo);
				}

				// Sending a message to a request accepts it
				if (getCachedConvo(did, channelId)?.status.peek() === 'request') {
					firehose.emitter.emit('accepted', channelId);
				}

				// Request a poll immediately
				firehose.poll();
			} catch (err) {
				const isReplyTargetGone = err instanceof ClientResponseError && err.error === 'ReplyTargetNotFound';

				// If it fails, replace with another fake message that has a retry method
				const replaced: ChannelMessage = {
					...placebo,
					id: TID.now(),
					$failure: {
						isReplyTargetGone,
						remove() {
							setMessages(($messages) => $messages.toSpliced($messages.lastIndexOf(replaced), 1));
						},
						retry() {
							batch(() => {
								replaced.$failure!.remove();
								sendMessage(isReplyTargetGone ? { ...raw, replyTo: undefined } : raw);
							});
						},
					},
				};

				if (canPlaceholder) {
					setMessages(($messages) => $messages.toSpliced($messages.lastIndexOf(placebo), 1, replaced));
				} else {
					// Insert as the last message since we didn't insert a placeholder before
					setMessages(($messages) => $messages.concat(replaced));
				}
			}
		};

		const deleteMessage = async (messageId: string) => {
			await ok(
				rpc.post('chat.bsky.convo.deleteMessageForSelf', {
					input: {
						convoId: channelId,
						messageId: messageId,
					},
				}),
			);

			firehose.poll();
		};

		const toggleReaction = async (message: MessageView, value: string) => {
			await reactions.toggle(message, value);
			firehose.poll();
		};

		return {
			messages,
			/** Finds someone who wrote or is mentioned in these messages */
			getProfile: (did: Did) => people().get(did),
			getReactions: reactions.get,
			getReactionError: reactions.getError,
			isDeleted: (messageId: string) => deletedIds().has(messageId),

			oldestRev,
			fetching,
			failed,

			doLoadUpwards,
			sendMessage,
			deleteMessage,
			toggleReaction,

			destroy,
			mount({ unread, atBottom }: { unread: Accessor<string | undefined>; atBottom: Accessor<boolean> }) {
				onMount(() => {
					if (!init) {
						init = true;

						doInitialLoad();

						runWithOwner(owner, () => {
							onCleanup(
								firehose.emitter.on('event', (event) => {
									if (event.convoId === channelId) {
										if (pendingEvents) {
											pendingEvents.push(event);
											return;
										}

										setMessages((messages) => processFirehoseEvents(messages, [event]));
									}
								}),
							);
						});
					}
				});

				{
					atBottoms.push(atBottom);
					onCleanup(() => atBottoms.splice(atBottoms.indexOf(atBottom), 1));
				}

				let entryCache = new Map<string, Entry>();
				const entries = createMemo<Entry[]>(() => {
					const entrants: Entry[] = [];
					const newEntryCache = new Map<string, Entry>();

					const $unread = unread();

					const arr = messages();
					let group: MessageView[] | undefined;
					let insertedUnread = $unread === undefined;

					const flushGroup = () => {
						assert(group !== undefined, `expected group to exist`);

						for (let idx = 0, len = group.length; idx < len; idx++) {
							const msg = group[idx];
							const head = idx === 0;
							const tail = idx !== len - 1;

							const key = `${msg.id}:${+head}:${+tail}`;
							const entry = (entryCache.get(key) as MessageEntry | undefined) ?? {
								type: EntryType.MESSAGE,
								message: msg,
								head: head,
								tail: tail,
							};

							newEntryCache.set(key, entry);
							entrants.push(entry);
						}

						group = undefined;
					};

					const pushDivider = (date: string, unread = false) => {
						const key = `${date}:${+unread}`;
						const entry = (entryCache.get(key) as DividerEntry | undefined) ?? {
							type: EntryType.DIVIDER,
							date,
							unread,
						};

						newEntryCache.set(key, entry);
						entrants.push(entry);
					};

					const pushSystem = (message: SystemMessageView) => {
						const key = `system:${message.id}`;
						const entry = (entryCache.get(key) as SystemEntry | undefined) ?? {
							type: EntryType.SYSTEM,
							message,
						};

						newEntryCache.set(key, entry);
						entrants.push(entry);
					};

					for (let idx = 0, len = arr.length; idx < len; idx++) {
						const item = arr[idx];

						// We're at the first message in history, push a divider.
						if (idx === 0 && oldestRev() === null) {
							pushDivider(item.sentAt);
						}

						if (!insertedUnread && item.rev !== '' && item.rev >= $unread!) {
							insertedUnread = true;

							if (group) {
								flushGroup();
							}

							pushDivider(item.sentAt, true);
						}

						const prev = idx !== 0 ? arr[idx - 1] : undefined;

						if (isSystemMessage(item)) {
							if (group) {
								flushGroup();
							}

							if (prev && !isSameDate(new Date(prev.sentAt), new Date(item.sentAt))) {
								pushDivider(item.sentAt);
							}

							pushSystem(item);
							continue;
						}

						if (item.$failure !== undefined) {
							if (group) {
								flushGroup();
							}

							group = [item];
							flushGroup();
							continue;
						}

						// First message in group
						if (!group) {
							// Groups check this themselves, system messages aren't in one
							if (
								prev &&
								isSystemMessage(prev) &&
								!isSameDate(new Date(prev.sentAt), new Date(item.sentAt))
							) {
								pushDivider(item.sentAt);
							}

							group = [item];
							continue;
						}

						// Grab the first and last message in group
						const firstInGroup = group[0];
						const lastInGroup = group[group.length - 1];

						const m = firstInGroup !== lastInGroup;

						{
							const a = new Date(lastInGroup.sentAt);
							const b = new Date(item.sentAt);

							const sameDate = isSameDate(a, b);

							// Separate messages if:
							// - Not the same date
							// - Not the same author
							// - 7 minutes has elapsed between this and the last in group
							// - 14 minutes has elapsed between this and the first in group
							if (
								!sameDate ||
								item.sender.did !== lastInGroup.sender.did ||
								b.getTime() - a.getTime() >= 420_000 ||
								(m && b.getTime() - new Date(firstInGroup.sentAt).getTime() >= 840_000)
							) {
								// Flush the group
								flushGroup();

								// Push a divider if it's specifically not the same date
								if (!sameDate) {
									pushDivider(item.sentAt);
								}

								// Rewind since we haven't dealt with this item yet
								idx--;
								continue;
							}
						}

						// We passed all those checks from above, so push it to the group array.
						group.push(item);
					}

					// Flush the remaining group, there's guaranteed to be one if there's at
					// least one message in the array.
					if (group) {
						flushGroup();
					}

					// Override the entry cache with the new one.
					entryCache = newEntryCache;
					return entrants;
				});

				return { entries };
			},
		};
	}, null);
};

const isSameDate = (a: Date, b: Date) => {
	return a.getDate() === b.getDate() && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
};

export interface MessageEntry {
	type: EntryType.MESSAGE;
	message: MessageView;
	/** First of a run of messages from the same sender */
	head: boolean;
	/** More messages of the same run follow */
	tail: boolean;
}

export interface SystemEntry {
	type: EntryType.SYSTEM;
	message: SystemMessageView;
}

export interface UnsentMessageEntry {}

export interface DividerEntry {
	type: EntryType.DIVIDER;
	date: string;
	unread: boolean;
}

export type Entry = MessageEntry | SystemEntry | DividerEntry;

export const enum EntryType {
	MESSAGE,
	UNSENT_MESSAGE,
	DIVIDER,
	SYSTEM,
}

export const enum FetchState {
	INITIAL,
	UPWARDS,
}
