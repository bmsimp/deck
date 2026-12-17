// Creating and running group chats
import type { ChatBskyActorDefs, ChatBskyConvoDefs } from '@atcute/bluesky';
import { type Client, ClientResponseError, ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';

import { graphemeLen } from '~/api/richtext/intl';
import { type SignalizedConvo, mergeConvo, mergeConvoMember } from '~/api/stores/convo';
import type { SignalizedProfile } from '~/api/stores/profiles';

import { type ConvoActionContext, leaveConvo } from './requests';

export interface GroupClientContext {
	did: Did;
	rpc: Client;
}

export interface NewGroup {
	name: string;
	members: Did[];
}

const NAME_MAX_GRAPHEMES = 50;
const NAME_MAX_BYTES = 500;

const encoder = new TextEncoder();

/** Says what's wrong with a group name, if anything */
export const checkGroupName = (name: string): string | undefined => {
	const trimmed = name.trim();

	if (trimmed === '') {
		return `Give the group a name.`;
	}
	if (graphemeLen(trimmed) > NAME_MAX_GRAPHEMES) {
		return `Names can be up to ${NAME_MAX_GRAPHEMES} characters.`;
	}
	if (encoder.encode(trimmed).length > NAME_MAX_BYTES) {
		return `That name is too long.`;
	}
};

/**
 * Creating a group isn't idempotent: every call makes a new group. While one
 * is on its way, submitting again gets that same group instead of a second
 * one, and a failure is never tried again without the viewer asking.
 */
export const createGroupCreator = ({ did, rpc }: GroupClientContext) => {
	let pending: Promise<SignalizedConvo> | undefined;

	return (group: NewGroup): Promise<SignalizedConvo> => {
		return (pending ??= (async () => {
			try {
				const data = await ok(
					rpc.post('chat.bsky.group.createGroup', {
						input: { name: group.name.trim(), members: group.members },
					}),
				);

				return mergeConvo(did, data.convo);
			} finally {
				pending = undefined;
			}
		})());
	};
};

/**
 * Whether someone can be added to one of the viewer's groups. Without their
 * setting, the server decides.
 */
export const canInviteToGroup = (profile: SignalizedProfile): boolean => {
	const viewer = profile.viewer;

	if (
		profile.did === profile.uid ||
		viewer.blocking.value ||
		viewer.blockingByList.value ||
		viewer.blockedBy.value
	) {
		return false;
	}

	const allowed = profile.associated.value.chat.allowGroupInvites;

	if (allowed === 'none') {
		return false;
	} else if (allowed === 'following') {
		return !!viewer.followedBy.value;
	}

	return true;
};

export interface GroupPermissions {
	isOwner: boolean;
	/** Renaming it and adding people */
	canEdit: boolean;
	canRemoveMembers: boolean;
	canLock: boolean;
	canUnlock: boolean;
}

export const getGroupPermissions = (convo: SignalizedConvo): GroupPermissions => {
	const isOwner = convo.isGroup && convo.owner.value?.did === convo.uid;
	const status = convo.lockStatus;
	const isUnlockedOwner = isOwner && status === 'unlocked';

	return {
		isOwner,
		canEdit: isUnlockedOwner,
		// The server lets the owner remove people from a locked group
		canRemoveMembers: isOwner,
		canLock: isUnlockedOwner,
		// Moderators' locks and permanent ones can't be undone by the owner
		canUnlock: isOwner && status === 'locked' && !convo.group!.lockStatusModerationOverride,
	};
};

/** What changing a group needs */
export interface GroupActionContext {
	rpc: Client;
	convo: SignalizedConvo;
}

/** Takes in the group as the server returned it after a change */
const applyChange = (convo: SignalizedConvo, view: ChatBskyConvoDefs.ConvoView) => {
	mergeConvo(convo.uid, view);
};

export const renameGroup = async ({ rpc, convo }: GroupActionContext, name: string): Promise<void> => {
	const data = await ok(
		rpc.post('chat.bsky.group.editGroup', { input: { convoId: convo.id, name: name.trim() } }),
	);

	applyChange(convo, data.convo);
};

/** Added people get a request that they have to accept */
export const addGroupMembers = async ({ rpc, convo }: GroupActionContext, members: Did[]): Promise<void> => {
	const data = await ok(rpc.post('chat.bsky.group.addMembers', { input: { convoId: convo.id, members } }));
	applyChange(convo, data.convo);
};

export const removeGroupMember = async ({ rpc, convo }: GroupActionContext, member: Did): Promise<void> => {
	const data = await ok(
		rpc.post('chat.bsky.group.removeMembers', { input: { convoId: convo.id, members: [member] } }),
	);

	applyChange(convo, data.convo);
};

/** Nobody can send messages or react in a locked group */
export const lockGroup = async ({ rpc, convo }: GroupActionContext): Promise<void> => {
	const data = await ok(rpc.post('chat.bsky.convo.lockConvo', { input: { convoId: convo.id } }));
	applyChange(convo, data.convo);
};

export const unlockGroup = async ({ rpc, convo }: GroupActionContext): Promise<void> => {
	const data = await ok(rpc.post('chat.bsky.convo.unlockConvo', { input: { convoId: convo.id } }));
	applyChange(convo, data.convo);
};

export interface GroupMember {
	profile: SignalizedProfile;
	role: ChatBskyActorDefs.MemberRole | undefined;
}

export interface GroupMembersPage {
	members: GroupMember[];
	cursor: string | undefined;
}

export const getGroupMembers = async (
	{ rpc, convo }: GroupActionContext,
	cursor: string | undefined,
	limit = 50,
): Promise<GroupMembersPage> => {
	const data = await ok(
		rpc.get('chat.bsky.convo.getConvoMembers', { params: { convoId: convo.id, cursor, limit } }),
	);

	return {
		members: data.members.map((member) => ({
			profile: mergeConvoMember(convo.uid, member),
			role: member.kind?.$type === 'chat.bsky.actor.defs#groupConvoMember' ? member.kind.role : undefined,
		})),
		cursor: data.cursor,
	};
};

export type LeaveGroupResult = 'left' | 'owner-must-lock';

/** The owner can't leave their group until it's locked, see `lockAndLeaveGroup` */
export const leaveGroup = async (context: ConvoActionContext): Promise<LeaveGroupResult> => {
	try {
		await leaveConvo(context);
		return 'left';
	} catch (err) {
		if (err instanceof ClientResponseError && err.error === 'OwnerCannotLeave') {
			return 'owner-must-lock';
		}

		throw err;
	}
};

export const lockAndLeaveGroup = async (context: ConvoActionContext): Promise<void> => {
	if (context.convo.lockStatus === 'unlocked') {
		await lockGroup(context);
	}

	await leaveConvo(context);
};

const ERROR_MESSAGES: Record<string, string> = {
	NotFollowedBySender: `Some of these people don't follow you, so you can't add them.`,
	UserForbidsGroups: `Some of these people don't allow being added to groups.`,
	MemberLimitReached: `This group is full.`,
	NewAccountCannotCreateGroup: `Your account is too new to create groups. Try again later.`,
	BlockedActor: `You can't add someone you've blocked.`,
	BlockedSubject: `You can't add someone who has blocked you.`,
	ConvoLocked: `This group is locked.`,
	ConvoLockedByModeration: `This group was locked by moderators, so it can't be unlocked.`,
	OwnerCannotLeave: `Lock the group before you leave it.`,
	InsufficientRole: `Only the group's owner can do that.`,
	RecipientNotFound: `Some of these accounts no longer exist.`,
	AccountSuspended: `Your account is suspended.`,
	InvalidConvo: `This group no longer exists, or you're not in it.`,
	// Join links
	EnabledJoinLinkAlreadyExists: `This group already has an invite link.`,
	NoJoinLink: `This group doesn't have an invite link.`,
	LinkAlreadyEnabled: `This invite link is already on.`,
	FollowRequired: `Only people the owner follows can join this group.`,
	LinkDisabled: `This invite link is turned off.`,
	InvalidCode: `This invite link doesn't work anymore.`,
	UserKicked: `You were removed from this group, so you can't join it again.`,
	InvalidJoinRequest: `This request is no longer waiting for an answer.`,
};

/** Puts an error from a group action into plain words */
export const describeGroupError = (err: unknown): string => {
	if (err instanceof ClientResponseError && Object.hasOwn(ERROR_MESSAGES, err.error)) {
		return ERROR_MESSAGES[err.error];
	}

	return `Something went wrong, try again.`;
};
