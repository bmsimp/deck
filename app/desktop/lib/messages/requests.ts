import { type Client, ok } from '@atcute/client';

import { updateProfileBlock } from '~/api/mutations/block-profile';
import type { SignalizedConvo } from '~/api/stores/convo';
import type { SignalizedProfile } from '~/api/stores/profiles';

import type { ChatFirehose } from './firehose';

export interface ConvoActionContext {
	rpc: Client;
	firehose: ChatFirehose;
	convo: SignalizedConvo;
}

export const acceptRequest = async ({ rpc, firehose, convo }: ConvoActionContext): Promise<void> => {
	await ok(rpc.post('chat.bsky.convo.acceptConvo', { input: { convoId: convo.id } }));

	firehose.emitter.emit('accepted', convo.id);
	firehose.poll();
};

/** Leaves a conversation, this is also how a request is declined. */
export const leaveConvo = async ({ rpc, firehose, convo }: ConvoActionContext): Promise<void> => {
	await ok(rpc.post('chat.bsky.convo.leaveConvo', { input: { convoId: convo.id } }));

	firehose.emitter.emit('left', convo.id);
	firehose.poll();
};

/**
 * Who to report and block for a request: the other person, or the owner of the
 * group. Nobody if they're gone.
 */
export const getReportedProfile = (convo: SignalizedConvo): SignalizedProfile | undefined => {
	const profile = convo.isGroup ? convo.owner.value : convo.recipients.value[0];
	return profile?.handle.value !== 'missing.invalid' ? profile : undefined;
};

export interface BlockAndLeaveResult {
	blocked: boolean;
	left: boolean;
}

/** Does as much as it can, so that failing to block someone doesn't keep you in. */
export const blockAndLeave = async (
	context: ConvoActionContext,
	profile: SignalizedProfile,
): Promise<BlockAndLeaveResult> => {
	const [blocked, left] = await Promise.allSettled([
		!profile.viewer.blocking.peek() && updateProfileBlock(profile, true),
		leaveConvo(context),
	]);

	return { blocked: blocked.status === 'fulfilled', left: left.status === 'fulfilled' };
};
