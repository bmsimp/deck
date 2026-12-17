// Join links: how people get into a group without being added by its owner
import type { ChatBskyEmbedJoinLink, ChatBskyGroupDefs } from '@atcute/bluesky';
import { ok } from '@atcute/client';
import type { Did } from '@atcute/lexicons';

import { type SignalizedConvo, mergeConvo, mergeConvoMember } from '~/api/stores/convo';
import type { SignalizedProfile } from '~/api/stores/profiles';

import type { GroupActionContext, GroupClientContext } from './groups';

export type JoinRule = ChatBskyGroupDefs.JoinRule;

export interface JoinLinkSettings {
	/** Everyone, or only people the owner follows */
	joinRule: JoinRule;
	/** Whether the owner has to approve each request */
	requireApproval: boolean;
}

/** Where a join link opens, the same address the official app shares */
export const getJoinLinkUrl = (code: string): string => {
	return `https://bsky.app/chat/${code}`;
};

/** Takes in the link as the server returned it after a change */
const applyJoinLink = (convo: SignalizedConvo, joinLink: ChatBskyGroupDefs.JoinLinkView) => {
	const group = convo.group;

	if (group) {
		convo.kind.value = { ...group, $type: 'chat.bsky.convo.defs#groupConvo', joinLink };
	}
};

export const createJoinLink = async (
	{ rpc, convo }: GroupActionContext,
	settings: JoinLinkSettings,
): Promise<void> => {
	const data = await ok(
		rpc.post('chat.bsky.group.createJoinLink', { input: { convoId: convo.id, ...settings } }),
	);

	applyJoinLink(convo, data.joinLink);
};

export const editJoinLink = async (
	{ rpc, convo }: GroupActionContext,
	changes: Partial<JoinLinkSettings>,
): Promise<void> => {
	const data = await ok(
		rpc.post('chat.bsky.group.editJoinLink', { input: { convoId: convo.id, ...changes } }),
	);

	applyJoinLink(convo, data.joinLink);
};

/** A turned-off link keeps its code, so turning it back on makes the same address work again */
export const setJoinLinkEnabled = async (
	{ rpc, convo }: GroupActionContext,
	enabled: boolean,
): Promise<void> => {
	const data = await ok(
		rpc.post(enabled ? 'chat.bsky.group.enableJoinLink' : 'chat.bsky.group.disableJoinLink', {
			input: { convoId: convo.id },
		}),
	);

	applyJoinLink(convo, data.joinLink);
};

/** The server stops counting join requests past this */
const JOIN_REQUEST_COUNT_CAP = 21;

/** How many people are waiting to be let in, for the owner. Nothing when nobody is. */
export const formatJoinRequestCount = (convo: SignalizedConvo): string | undefined => {
	const count = convo.group?.joinRequestCount;

	if (!count) {
		return;
	}

	return count >= JOIN_REQUEST_COUNT_CAP ? `${JOIN_REQUEST_COUNT_CAP - 1}+` : `${count}`;
};

export interface JoinRequest {
	profile: SignalizedProfile;
	requestedAt: string;
}

export interface JoinRequestsPage {
	requests: JoinRequest[];
	cursor: string | undefined;
}

export const getJoinRequests = async (
	{ rpc, convo }: GroupActionContext,
	cursor: string | undefined,
	limit = 50,
): Promise<JoinRequestsPage> => {
	const data = await ok(
		rpc.get('chat.bsky.group.listJoinRequests', { params: { convoId: convo.id, cursor, limit } }),
	);

	return {
		requests: data.requests.map((request) => ({
			profile: mergeConvoMember(convo.uid, request.requestedBy),
			requestedAt: request.requestedAt,
		})),
		cursor: data.cursor,
	};
};

export const approveJoinRequest = async ({ rpc, convo }: GroupActionContext, member: Did): Promise<void> => {
	const data = await ok(
		rpc.post('chat.bsky.group.approveJoinRequest', { input: { convoId: convo.id, member } }),
	);

	mergeConvo(convo.uid, data.convo);
};

export const rejectJoinRequest = async (context: GroupActionContext, member: Did): Promise<void> => {
	const { rpc, convo } = context;

	await ok(rpc.post('chat.bsky.group.rejectJoinRequest', { input: { convoId: convo.id, member } }));

	// Nothing comes back, so get the new count
	await refreshGroup(context);
};

/** Opening the list of requests */
export const markJoinRequestsRead = async ({ rpc, convo }: GroupActionContext): Promise<void> => {
	await ok(rpc.post('chat.bsky.group.updateJoinRequestsRead', { input: { convoId: convo.id } }));
};

const refreshGroup = async ({ rpc, convo }: GroupActionContext): Promise<void> => {
	try {
		const data = await ok(rpc.get('chat.bsky.convo.getConvo', { params: { convoId: convo.id } }));
		mergeConvo(convo.uid, data.convo);
	} catch {
		// The log brings it eventually
	}
};

export type JoinLinkPreview = ChatBskyEmbedJoinLink.View['joinLinkPreview'];

/** What a join link offers the viewer */
export type JoinLinkState =
	| { kind: 'open'; action: 'Join' | 'Request to join'; convoId: string }
	/** They asked to join and are waiting for the owner */
	| { kind: 'pending'; convoId: string }
	| { kind: 'member'; convoId: string }
	| { kind: 'disabled' }
	| { kind: 'invalid' };

export const getJoinLinkState = (preview: JoinLinkPreview): JoinLinkState => {
	switch (preview.$type) {
		case 'chat.bsky.group.defs#joinLinkPreviewView': {
			const convoId = preview.convoId;

			if (preview.convo) {
				return { kind: 'member', convoId };
			}
			if (preview.viewer?.requestedAt) {
				return { kind: 'pending', convoId };
			}

			return { kind: 'open', action: preview.requireApproval ? 'Request to join' : 'Join', convoId };
		}
		case 'chat.bsky.group.defs#disabledJoinLinkPreviewView': {
			return { kind: 'disabled' };
		}
	}

	return { kind: 'invalid' };
};

/** What a link leads to right now, a message only has what it led to when it was loaded */
export const getJoinLinkPreview = async (
	{ rpc }: GroupClientContext,
	code: string,
): Promise<JoinLinkPreview> => {
	const data = await ok(rpc.get('chat.bsky.group.getJoinLinkPreviews', { params: { codes: [code] } }));
	const preview = data.joinLinkPreviews[0];

	if (!preview) {
		throw new Error(`no preview for this join link`);
	}

	return preview;
};

/** A group the viewer joined comes with it, if the server sent it */
export type JoinResult = { status: 'joined'; convo: SignalizedConvo | undefined } | { status: 'pending' };

/** Joins the group, or asks its owner to be let in if the link needs that */
export const requestToJoin = async ({ did, rpc }: GroupClientContext, code: string): Promise<JoinResult> => {
	const data = await ok(rpc.post('chat.bsky.group.requestJoin', { input: { code } }));

	if (data.status === 'joined') {
		return { status: 'joined', convo: data.convo && mergeConvo(did, data.convo) };
	}

	return { status: 'pending' };
};

export const withdrawJoinRequest = async ({ rpc }: GroupClientContext, convoId: string): Promise<void> => {
	await ok(rpc.post('chat.bsky.group.withdrawJoinRequest', { input: { convoId } }));
};
