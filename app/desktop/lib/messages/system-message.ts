import type { ChatBskyConvoDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

/** Describes something that happened in a group */
export const getSystemMessageText = (
	data: ChatBskyConvoDefs.SystemMessageView['data'],
	uid: Did,
	getName: (did: Did) => string | undefined,
): string => {
	const subject = ({ did }: ChatBskyConvoDefs.SystemMessageReferredUser) => {
		return did === uid ? `You` : getName(did) || `Someone`;
	};
	const object = ({ did }: ChatBskyConvoDefs.SystemMessageReferredUser) => {
		return did === uid ? `you` : getName(did) || `someone`;
	};

	switch (data.$type) {
		case 'chat.bsky.convo.defs#systemMessageDataAddMember':
			return `${subject(data.addedBy)} added ${object(data.member)}`;
		case 'chat.bsky.convo.defs#systemMessageDataRemoveMember':
			return `${subject(data.removedBy)} removed ${object(data.member)}`;
		case 'chat.bsky.convo.defs#systemMessageDataMemberJoin':
			return `${subject(data.member)} joined`;
		case 'chat.bsky.convo.defs#systemMessageDataMemberLeave':
			return `${subject(data.member)} left`;
		case 'chat.bsky.convo.defs#systemMessageDataLockConvo':
			return `${subject(data.lockedBy)} locked the group`;
		case 'chat.bsky.convo.defs#systemMessageDataLockConvoPermanently':
			return `${subject(data.lockedBy)} locked the group for good`;
		case 'chat.bsky.convo.defs#systemMessageDataUnlockConvo':
			return `${subject(data.unlockedBy)} unlocked the group`;
		case 'chat.bsky.convo.defs#systemMessageDataCreateJoinLink':
			return `An invite link was created`;
		case 'chat.bsky.convo.defs#systemMessageDataEditJoinLink':
			return `The invite link was changed`;
		case 'chat.bsky.convo.defs#systemMessageDataEnableJoinLink':
			return `The invite link was turned on`;
		case 'chat.bsky.convo.defs#systemMessageDataDisableJoinLink':
			return `The invite link was turned off`;
		case 'chat.bsky.convo.defs#systemMessageDataEditGroup':
			if (data.newName && data.newName !== data.oldName) {
				return `The group is now called “${data.newName}”`;
			}
	}

	return `The group was changed`;
};
