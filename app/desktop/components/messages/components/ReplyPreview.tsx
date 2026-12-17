import { type RepliedMessage, getReplyPreview } from '~/desktop/lib/messages/reply-preview';

import { useChannel } from '../contexts/channel';
import { getParticipantName } from '../utils/chat';

export interface ReplyPreviewProps {
	/** Expected to be static */
	replyTo: RepliedMessage;
	class?: string;
}

/** Shows the message that's being replied to */
const ReplyPreview = (props: ReplyPreviewProps) => {
	const state = useChannel();

	const preview = () => getReplyPreview(props.replyTo, state.channel.isDeleted);

	const name = () => {
		const sender = preview().sender;
		return sender && getParticipantName(state, sender, `Unknown member`);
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
