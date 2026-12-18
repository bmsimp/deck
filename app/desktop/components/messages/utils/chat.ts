import type { Did } from '@atcute/lexicons';

import type { SignalizedConvo } from '~/api/stores/convo';
import { type SignalizedProfile, getCachedProfile } from '~/api/stores/profiles';

import type { ChannelState } from '../contexts/channel';

export const isChatDeletedAccount = (convo: SignalizedConvo) => {
	const recipients = convo.recipients.value;
	return !convo.isGroup && recipients.length === 1 && recipients[0].handle.value === 'missing.invalid';
};

export const getChatName = (profile: SignalizedProfile) => {
	return profile.displayName.value || profile.handle.value;
};

/** Finds someone in a conversation. Groups don't list all of their members, so this can come up empty. */
export const findMember = (convo: SignalizedConvo, did: Did): SignalizedProfile | undefined => {
	return (
		convo.recipients.value.find((recipient) => recipient.did === did) ?? getCachedProfile(convo.uid, did)
	);
};

/** Names someone who took part in a conversation */
export const getParticipantName = ({ channel, convo }: ChannelState, did: Did, fallback: string): string => {
	if (did === convo.uid) {
		return `You`;
	}

	const profile = channel.getProfile(did) ?? findMember(convo, did);
	return profile ? getChatName(profile) : fallback;
};

export const formatMemberCount = (count: number) => {
	return count === 1 ? `1 member` : `${count} members`;
};
