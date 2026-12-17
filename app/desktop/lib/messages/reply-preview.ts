import type { ChatBskyConvoDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

type MessageView = ChatBskyConvoDefs.MessageView;

export interface ReplyPreviewInfo {
	/** Who wrote the message, if we're allowed to know */
	sender?: Did;
	text: string;
	/** Whether the text describes the message, instead of being what it said */
	isPlaceholder: boolean;
}

/** Describes a message that's being replied to */
export const getReplyPreview = (
	message: MessageView | NonNullable<MessageView['replyTo']>,
	isDeleted: (messageId: string) => boolean,
): ReplyPreviewInfo => {
	if (message.$type === 'chat.bsky.convo.defs#messageBeforeUserJoinedGroupView') {
		return { text: `Sent before you joined`, isPlaceholder: true };
	}

	const sender = message.sender.did;

	if (message.$type === 'chat.bsky.convo.defs#deletedMessageView' || isDeleted(message.id)) {
		return { sender, text: `Message deleted`, isPlaceholder: true };
	}

	return message.text
		? { sender, text: message.text, isPlaceholder: false }
		: { sender, text: `Sent an attachment`, isPlaceholder: true };
};
