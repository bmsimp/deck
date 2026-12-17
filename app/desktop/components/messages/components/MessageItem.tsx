import { Show, createSignal } from 'solid-js';

import type { SignalizedConvo } from '~/api/stores/convo';

import type { ChannelMessage } from '~/desktop/lib/messages/channel';
import { getReactionError } from '~/desktop/lib/messages/reactions';

import { IconButton } from '~/com/primitives/icon-button';

import LiveRing from '~/com/components/LiveRing';
import ProfileAvatar from '~/com/components/ProfileAvatar';
import RichTextRenderer from '~/com/components/RichTextRenderer';
import TimeAgo from '~/com/components/TimeAgo';
import EmojiFlyout from '~/com/components/emojis/EmojiFlyout';

import MoreHorizIcon from '~/com/icons/baseline-more-horiz';
import EmojiEmotionsOutlinedIcon from '~/com/icons/outline-emoji-emotions';

import { useChannel } from '../contexts/channel';
import { findMember, getChatName } from '../utils/chat';
import { formatChatReltime } from '../utils/intl';

import JoinLinkCard from './JoinLinkCard';
import MessageOverflowAction from './MessageOverflowAction';
import MessageReactions from './MessageReactions';
import ReplyPreview from './ReplyPreview';

/** All props are expected to be static */
export interface MessageItemProps {
	convo: SignalizedConvo;
	item: ChannelMessage;
	/** First of a run of messages from the same sender */
	head?: boolean;
	/** More messages of the same run follow */
	tail?: boolean;
}

const MessageItem = ({ convo, item, head, tail }: MessageItemProps) => {
	const { channel } = useChannel();

	const isSender = convo.self.did == item.sender.did;

	// It's clear who the other person is if there's only one
	const isAttributed = convo.isGroup && !isSender;
	const sender = () => channel.getProfile(item.sender.did) ?? findMember(convo, item.sender.did);

	const embed = item.embed;
	const joinLink = embed?.$type === 'chat.bsky.embed.joinLink#view' ? embed : undefined;

	const isDraft = isSender && item.rev === '';
	const failure = isDraft && item.$failure;

	const [reactionError, setReactionError] = createSignal<string>();

	const react = async (value: string) => {
		setReactionError();

		try {
			await channel.toggleReaction(item, value);
		} catch (err) {
			setReactionError(getReactionError(err));
		}
	};

	return (
		<div class={`px-3` + (tail ? ` mb-1.5` : ` mb-6`)}>
			{isAttributed && head && (
				<p class="mb-1 overflow-hidden text-ellipsis whitespace-nowrap pl-10 text-xs font-medium text-muted-fg">
					{(() => {
						const profile = sender();
						return profile ? getChatName(profile) : `Unknown member`;
					})()}
				</p>
			)}

			<div class={`group flex items-center`}>
				{isAttributed && (
					<div class="relative mr-2 h-8 w-8 shrink-0 self-end">
						{!tail && (
							<>
								<ProfileAvatar
									uid={convo.uid}
									did={/* @once */ item.sender.did}
									src={sender()?.avatar.value}
									labels={sender()?.labels.value}
									class="h-8 w-8 rounded-full"
								/>
								<LiveRing uid={convo.uid} did={/* @once */ item.sender.did} status={sender()?.status.value} />
							</>
						)}
					</div>
				)}

				{isSender && (
					<>
						<div class="grow"></div>
						<MessageAccessory item={item} draft={isDraft} onReact={react} />
					</>
				)}

				<div
					class={
						`min-w-0 rounded-lg px-3 py-2 text-sm` +
						(isSender ? ` bg-accent text-white` : ` bg-secondary/30`) +
						(!tail ? (isSender ? ` rounded-br-none` : ` rounded-bl-none`) : ``) +
						(isDraft ? ` opacity-60` : ``)
					}
				>
					{item.replyTo && (
						<ReplyPreview
							replyTo={item.replyTo}
							class={`mb-1.5` + (isSender ? ` border-white/60` : ` border-muted-fg`)}
						/>
					)}

					<div class="whitespace-pre-wrap break-words text-sm empty:hidden">
						{(item.text || !joinLink) && (
							<RichTextRenderer text={/* @once */ item.text} facets={/* @once */ item.facets} />
						)}
					</div>

					{joinLink && (
						<div class={item.text && `mt-2`}>
							<JoinLinkCard embed={joinLink} />
						</div>
					)}
				</div>

				{!isSender && (
					<>
						<MessageAccessory item={item} onReact={react} />
						<div class="grow"></div>
					</>
				)}
			</div>

			<MessageReactions
				item={item}
				onReact={react}
				class={(isSender ? `justify-end` : ``) + (isAttributed ? ` pl-10` : ``)}
			/>

			<Show when={reactionError()}>
				<p
					class={
						`mt-1.5 text-xs text-red-500` + (isSender ? ` text-right` : ``) + (isAttributed ? ` pl-10` : ``)
					}
				>
					{reactionError()}
				</p>
			</Show>

			{failure ? (
				<div class="mt-1.5 text-right text-xs text-muted-fg">
					<span class="text-red-500">
						{failure.isReplyTargetGone ? `The message you replied to is gone` : `Failed to send`}
					</span>
					<span class="px-1">·</span>
					<button onClick={failure.retry} class="text-accent hover:underline">
						{failure.isReplyTargetGone ? `Send without reply` : `Retry`}
					</button>
					<span class="px-1">·</span>
					<button onClick={failure.remove} class="text-accent hover:underline">
						Delete message
					</button>
				</div>
			) : !tail ? (
				<TimeAgo value={/* @once */ item.sentAt} relative={formatChatReltime}>
					{(relative) => (
						<div
							class={
								`mt-1.5 text-xs text-muted-fg` +
								(isSender ? ` text-right` : ` text-left`) +
								(isAttributed ? ` pl-10` : ``)
							}
						>
							{relative()}
						</div>
					)}
				</TimeAgo>
			) : null}
		</div>
	);
};

export default MessageItem;

export interface MessageAccessoryProps {
	/** Expected to be static */
	item: ChannelMessage;
	/** Expected to be static */
	draft?: boolean;
	/** Expected to be static */
	onReact: (value: string) => void;
}

const MessageAccessory = ({ item, draft, onReact }: MessageAccessoryProps) => {
	const { canSend } = useChannel();

	return (
		<div class="flex shrink-0 gap-1 px-2 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
			{!draft ? (
				<>
					<Show when={canSend()}>
						<EmojiFlyout onPick={(emoji) => onReact(emoji.picked)}>
							<button title="Add reaction" class={/* @once */ IconButton({ color: 'muted' })}>
								<EmojiEmotionsOutlinedIcon />
							</button>
						</EmojiFlyout>
					</Show>

					<MessageOverflowAction item={item}>
						<button title="Actions" class={/* @once */ IconButton({ color: 'muted' })}>
							<MoreHorizIcon />
						</button>
					</MessageOverflowAction>
				</>
			) : (
				<div class="w-8"></div>
			)}
		</div>
	);
};
