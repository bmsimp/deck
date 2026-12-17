import { createContext, useContext } from 'solid-js';

import type { Client } from '@atcute/client';
import type { Did } from '@atcute/lexicons';

import { assert } from '~/utils/misc';

import type { Channel } from '~/desktop/lib/messages/channel';
import type { ChannelListing } from '~/desktop/lib/messages/channel-listing';
import type { ChatFirehose } from '~/desktop/lib/messages/firehose';
import type { LRU } from '~/desktop/lib/messages/lru';

import type { View } from './router';

export interface ChatRouterState {
	readonly current: View;
	readonly canGoBack: boolean;
	back(): void;
	to(next: View): void;
	replace(next: View): void;
}

export interface ChatPaneState {
	did: Did;
	rpc: Client;
	firehose: ChatFirehose;
	channels: LRU<string, Channel>;
	/** Conversations the viewer has accepted */
	inbox: ChannelListing;
	/** Conversations waiting for an answer from the viewer */
	requests: ChannelListing;

	router: ChatRouterState;

	isOpen(): boolean;
	close(): void;
	changeAccount(next: Did): void;
}

export const ChatPaneContext = createContext<ChatPaneState>();

export const useChatPane = (): ChatPaneState => {
	const state = useContext(ChatPaneContext);
	assert(state !== undefined, `useChatPane should be used within <ChatPaneContext.Provider>`);

	return state;
};
