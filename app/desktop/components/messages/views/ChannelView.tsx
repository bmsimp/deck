import { Match, type ResourceOptions, Show, Switch, createResource, onCleanup } from 'solid-js';

import { ok } from '@atcute/client';

import { type SignalizedConvo, getCachedConvo, mergeConvo } from '~/api/stores/convo';

import { signal } from '~/utils/signals';

import type { ChannelMessage } from '~/desktop/lib/messages/channel';

import ChannelHeader from '../components/ChannelHeader';
import ChannelMessages, { type ChannelMessagesRef } from '../components/ChannelMessages';
import Composition from '../components/Composition';
import CompositionBlocked from '../components/CompositionBlocked';
import CompositionDisabled from '../components/CompositionDisabled';
import CompositionLocked from '../components/CompositionLocked';
import FirehoseIndicator from '../components/FirehoseStatus';
import RequestActions from '../components/RequestActions';
import { ChannelContext, type ChannelState } from '../contexts/channel';
import { useChatPane } from '../contexts/chat';
import type { ViewKind, ViewParams } from '../contexts/router';

const ChannelView = ({ id }: ViewParams<ViewKind.CHANNEL>) => {
	const { did, firehose, channels, rpc, router } = useChatPane();

	const getInitialConvo = (): ResourceOptions<SignalizedConvo> => {
		const convo = getCachedConvo(did, id);
		return convo ? { initialValue: convo } : {};
	};

	const [convo] = createResource(async () => {
		const data = await ok(rpc.get('chat.bsky.convo.getConvo', { params: { convoId: id } }));
		return mergeConvo(did, data.convo);
	}, getInitialConvo());

	return (
		<Show when={convo.latest} keyed>
			{(convo) => {
				let inputRef: HTMLTextAreaElement | undefined;
				let messagesRef: ChannelMessagesRef | undefined;

				const channel = channels.get(convo.id);
				onCleanup(firehose.requestPollInterval(3_000));

				onCleanup(
					firehose.emitter.on('event', (event) => {
						if (event.$type === 'chat.bsky.convo.defs#logLeaveConvo') {
							if (event.convoId === convo.id) {
								router.back();
							}
						}
					}),
				);

				onCleanup(
					firehose.emitter.on('left', (convoId) => {
						if (convoId === convo.id) {
							router.back();
							channels.delete(convoId);
						}
					}),
				);

				const isBlocking = () => {
					// You can still talk to everyone else in a group
					if (convo.isGroup) {
						return false;
					}

					return convo.recipients.value.every((recipient) => {
						const viewer = recipient.viewer;
						return viewer.blocking.value !== undefined || viewer.blockingByList.value !== undefined;
					});
				};

				/** What keeps the viewer from sending messages and reacting to them */
				const restriction = () => {
					if (convo.disabled.value) {
						return 'disabled';
					}
					if (isBlocking()) {
						return 'blocking';
					}
					if (convo.lockStatus !== 'unlocked') {
						return 'locked';
					}
				};

				const state: ChannelState = {
					convo,
					channel,
					canSend: () => restriction() === undefined,
					replyTarget: signal<ChannelMessage | undefined>(undefined),
				};

				const handleKeyDown = (ev: KeyboardEvent) => {
					if (!ev.defaultPrevented) {
						if (ev.key === 'Escape') {
							ev.preventDefault();
							inputRef!.focus();
							messagesRef!.jumpToBottom();
						} else if (ev.key === 'PageUp') {
							ev.preventDefault();
							messagesRef!.scrollUp();
						} else if (ev.key === 'PageDown') {
							ev.preventDefault();
							messagesRef!.scrollDown();
						}
					}
				};

				return (
					<div onKeyDown={handleKeyDown} class="contents">
						<ChannelContext.Provider value={state}>
							<ChannelHeader />
							<FirehoseIndicator />

							<div class="flex min-h-0 shrink grow flex-col-reverse">
								<Switch fallback={<Composition ref={(ref) => (inputRef = ref)} />}>
									<Match when={restriction() === 'disabled'}>
										<CompositionDisabled />
									</Match>
									<Match when={restriction() === 'blocking'}>
										<CompositionBlocked />
									</Match>
									<Match when={restriction() === 'locked'}>
										<CompositionLocked permanent={convo.lockStatus === 'locked-permanently'} />
									</Match>
								</Switch>

								<Show when={convo.isRequest}>
									<RequestActions />
								</Show>

								<ChannelMessages ref={(ref) => (messagesRef = ref)} />
							</div>
						</ChannelContext.Provider>
					</div>
				);
			}}
		</Show>
	);
};

export default ChannelView;
