import type { ChatBskyConvoDefs } from '@atcute/bluesky';

import { getSystemMessageText } from '~/desktop/lib/messages/system-message';

import { useChannel } from '../contexts/channel';
import { useChatPane } from '../contexts/chat';
import { findMember, getChatName } from '../utils/chat';
import { formatChatReltime } from '../utils/intl';

export interface SystemMessageProps {
	/** Expected to be static */
	item: ChatBskyConvoDefs.SystemMessageView;
}

const SystemMessage = ({ item }: SystemMessageProps) => {
	const { did } = useChatPane();
	const { channel, convo } = useChannel();

	const text = () => {
		return getSystemMessageText(item.data, did, (did) => {
			const member = channel.getProfile(did) ?? findMember(convo, did);
			return member && getChatName(member);
		});
	};

	return (
		<div
			title={/* @once */ formatChatReltime(item.sentAt)}
			class="mx-3 mb-6 flex items-center gap-3 text-xs font-medium text-muted-fg"
		>
			<div class="grow border-b border-divider"></div>
			<span class="min-w-0 max-w-[80%] break-words text-center">{text()}</span>
			<div class="grow border-b border-divider"></div>
		</div>
	);
};

export default SystemMessage;
