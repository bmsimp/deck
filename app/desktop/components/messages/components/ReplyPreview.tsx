import type { ChannelMessage } from '~/desktop/lib/messages/channel';
import { getReplyPreview } from '~/desktop/lib/messages/reply-preview';

import { useChannel } from '../contexts/channel';
import { findMember, getChatName } from '../utils/chat';

export interface ReplyPreviewProps {
	/** Expected to be static */
	replyTo: ChannelMessage | NonNullable<ChannelMessage['replyTo']>;
	class?: string;
}

/** Shows the message that's being replied to */
const ReplyPreview = (props: ReplyPreviewProps) => {
	const { channel, convo } = useChannel();

	const preview = () => getReplyPreview(props.replyTo, channel.isDeleted);

	const name = () => {
		const sender = preview().sender;

		if (sender === undefined || sender === convo.uid) {
			return sender && `You`;
		}

		const profile = channel.getProfile(sender) ?? findMember(convo, sender);
		return profile ? getChatName(profile) : `Unknown member`;
	};

	return (
		<div class={`min-w-0 border-l-2 pl-2 text-xs ${props.class ?? ``}`}>
			{name() && <p class="overflow-hidden text-ellipsis whitespace-nowrap font-bold">{name()}</p>}
			<p class="line-clamp-2 break-words opacity-80" classList={{ italic: preview().isPlaceholder }}>
				{preview().text}
			</p>
		</div>
	);
};

export default ReplyPreview;
