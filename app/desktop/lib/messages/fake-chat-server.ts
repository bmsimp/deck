// A chat server for tests, it keeps conversations and a log in memory.
import type { ChatBskyActorDefs, ChatBskyConvoDefs } from '@atcute/bluesky';
import { Client } from '@atcute/client';
import type { Did } from '@atcute/lexicons';

import type { ConvoEvent } from './firehose';

type ConvoView = ChatBskyConvoDefs.ConvoView;
type MessageView = ChatBskyConvoDefs.MessageView;
type SystemMessageView = ChatBskyConvoDefs.SystemMessageView;
type Member = ChatBskyActorDefs.ProfileViewBasic;

export const ME: Did = 'did:plc:mememememememememememe';
export const ALICE: Did = 'did:plc:alicealicealicealicealic';
export const BOB: Did = 'did:plc:bobbobbobbobbobbobbobbob';
export const CAROL: Did = 'did:plc:carolcarolcarolcarolcaro';

const NAMES: Record<Did, string> = { [ME]: 'Me', [ALICE]: 'Alice', [BOB]: 'Bob', [CAROL]: 'Carol' };

export const member = (did: Did, extra?: Partial<Member>): Member => {
	const name = NAMES[did];
	return { did, handle: `${name.toLowerCase()}.test`, displayName: name, ...extra };
};

export const groupMember = (did: Did, role: 'owner' | 'standard' = 'standard'): Member => {
	return member(did, { kind: { $type: 'chat.bsky.actor.defs#groupConvoMember', role } });
};

export const direct = (id: string, extra?: Partial<ConvoView>): ConvoView => ({
	id,
	rev: '1',
	kind: { $type: 'chat.bsky.convo.defs#directConvo' },
	status: 'accepted',
	members: [member(ME), member(ALICE)],
	muted: false,
	unreadCount: 0,
	...extra,
});

export const group = (
	id: string,
	extra?: Partial<ConvoView>,
	info?: Partial<ChatBskyConvoDefs.GroupConvo>,
): ConvoView => ({
	...direct(id),
	kind: {
		$type: 'chat.bsky.convo.defs#groupConvo',
		name: 'Book club',
		createdAt: '2026-12-01T00:00:00.000Z',
		lockStatus: 'unlocked',
		lockStatusModerationOverride: false,
		memberCount: 3,
		memberLimit: 100,
		...info,
	},
	members: [groupMember(ALICE, 'owner'), groupMember(BOB), groupMember(ME)],
	...extra,
});

export const message = (id: string, sender: Did, extra?: Partial<MessageView>) => ({
	$type: 'chat.bsky.convo.defs#messageView' as const,
	id,
	rev: id,
	sender: { did: sender },
	sentAt: '2026-12-10T12:00:00.000Z',
	text: `message ${id}`,
	...extra,
});

export const systemMessage = (
	id: string,
	data: SystemMessageView['data'],
	extra?: Partial<SystemMessageView>,
) => ({
	$type: 'chat.bsky.convo.defs#systemMessageView' as const,
	id,
	rev: id,
	sentAt: '2026-12-10T12:00:00.000Z',
	data,
	...extra,
});

export const reaction = (value: string, sender: Did, createdAt = '2026-12-10T12:01:00.000Z') => ({
	value,
	sender: { did: sender },
	createdAt,
});

/** Throw from an answer to fail with a named error */
class FakeError {
	constructor(readonly error: string) {}
}

export interface FakeRequest {
	nsid: string;
	params: Record<string, string>;
	input: any;
	headers: Headers;
}

export const createFakeChatServer = () => {
	const server = {
		convos: [] as ConvoView[],
		/** What `listConvoRequests` returns besides conversations */
		joinRequests: [] as unknown[],
		messages: [] as (MessageView | SystemMessageView)[],
		relatedProfiles: [] as Member[],
		logs: [] as ConvoEvent[],
		/** Every request received, in order */
		requests: [] as FakeRequest[],
		/** Methods that fail */
		failing: new Set<string>(),
		/** Name of the error that failing methods return */
		error: 'InvalidConvo',
		/** Called before a request is answered, return a promise to hold it */
		before: undefined as ((request: FakeRequest) => Promise<void> | undefined) | undefined,
		/** Most conversations in one page */
		pageSize: 100,

		calls(nsid: string) {
			return server.requests.filter((request) => request.nsid === nsid);
		},
	};

	const paginate = <T>(items: T[], params: Record<string, string>) => {
		const start = Number(params.cursor ?? 0);
		const end = start + Math.min(Number(params.limit), server.pageSize);

		return { items: items.slice(start, end), cursor: end < items.length ? '' + end : undefined };
	};

	const findConvo = (convoId: string) => {
		const convo = server.convos.find((c) => c.id === convoId);
		if (!convo) {
			throw new FakeError('InvalidConvo');
		}

		return convo;
	};

	const groupInfo = (convo: ConvoView) => {
		if (convo.kind?.$type !== 'chat.bsky.convo.defs#groupConvo') {
			throw new FakeError('InvalidConvo');
		}

		return convo.kind;
	};

	const changed = (convo: ConvoView) => {
		convo.rev = '' + (Number(convo.rev) + 1);
		return { convo };
	};

	const answer = ({ nsid, params, input }: FakeRequest): unknown => {
		switch (nsid) {
			case 'chat.bsky.group.createGroup': {
				const convo = group(`group${server.convos.length + 1}`, {
					members: [groupMember(ME, 'owner'), ...input.members.map((did: Did) => groupMember(did))],
				});

				Object.assign(groupInfo(convo), { name: input.name, memberCount: input.members.length + 1 });
				server.convos.push(convo);

				return { convo };
			}
			case 'chat.bsky.group.editGroup': {
				const convo = findConvo(input.convoId);
				groupInfo(convo).name = input.name;

				return changed(convo);
			}
			case 'chat.bsky.group.addMembers': {
				const convo = findConvo(input.convoId);
				const added = input.members.map((did: Did) => groupMember(did));

				convo.members = [...convo.members, ...added];
				groupInfo(convo).memberCount += added.length;

				return { ...changed(convo), addedMembers: added };
			}
			case 'chat.bsky.group.removeMembers': {
				const convo = findConvo(input.convoId);
				const before = convo.members.length;

				convo.members = convo.members.filter((m) => !input.members.includes(m.did));
				groupInfo(convo).memberCount -= before - convo.members.length;

				return changed(convo);
			}
			case 'chat.bsky.convo.lockConvo':
			case 'chat.bsky.convo.unlockConvo': {
				const convo = findConvo(input.convoId);
				groupInfo(convo).lockStatus = nsid === 'chat.bsky.convo.lockConvo' ? 'locked' : 'unlocked';

				return changed(convo);
			}
			case 'chat.bsky.convo.getConvoMembers': {
				const { items, cursor } = paginate(findConvo(params.convoId).members, params);
				return { members: items, cursor };
			}
			case 'chat.bsky.convo.listConvos': {
				const matches = server.convos.filter((c) => !params.status || c.status === params.status);
				const { items, cursor } = paginate(matches, params);

				return { convos: items, cursor };
			}
			case 'chat.bsky.convo.listConvoRequests': {
				const matches = [
					...server.joinRequests,
					...server.convos
						.filter((c) => c.status === 'request')
						.map((c) => ({ $type: 'chat.bsky.convo.defs#convoView', ...c })),
				];
				const { items, cursor } = paginate(matches, params);

				return { requests: items, cursor };
			}
			case 'chat.bsky.convo.getConvo': {
				const convo = server.convos.find((c) => c.id === params.convoId);
				return convo && { convo };
			}
			case 'chat.bsky.convo.getMessages': {
				// Newest first
				return { messages: server.messages.toReversed(), relatedProfiles: server.relatedProfiles };
			}
			case 'chat.bsky.convo.getLog': {
				const logs = server.logs;
				server.logs = [];

				return { logs, cursor: 'log' };
			}
			case 'chat.bsky.convo.sendMessage': {
				return message('900', ME, { text: input.message.text });
			}
			case 'chat.bsky.convo.addReaction':
			case 'chat.bsky.convo.removeReaction': {
				return { message: server.messages.find((m) => m.id === input.messageId) };
			}
			case 'chat.bsky.convo.leaveConvo': {
				const convo = server.convos.find((c) => c.id === input.convoId);
				const self = convo?.members.find((m) => m.did === ME);
				const isOwner =
					self?.kind?.$type === 'chat.bsky.actor.defs#groupConvoMember' && self.kind.role === 'owner';

				if (convo && isOwner && groupInfo(convo).lockStatus === 'unlocked') {
					throw new FakeError('OwnerCannotLeave');
				}

				return { convoId: input.convoId, rev: '2' };
			}
			case 'chat.bsky.convo.acceptConvo': {
				return { convoId: input.convoId, rev: '2' };
			}
		}
	};

	const rpc = new Client({
		handler: async (pathname, init) => {
			const url = new URL(pathname, 'https://chat.test');
			const request: FakeRequest = {
				nsid: url.pathname.slice('/xrpc/'.length),
				params: Object.fromEntries(url.searchParams),
				input: init.body ? JSON.parse(await new Response(init.body).text()) : undefined,
				headers: new Headers(init.headers),
			};

			server.requests.push(request);

			let result: unknown;
			let error = server.error;

			try {
				result = structuredClone(answer(request));
			} catch (err) {
				if (!(err instanceof FakeError)) {
					throw err;
				}

				error = err.error;
			}

			await server.before?.(request);

			if (init.signal?.aborted) {
				throw init.signal.reason;
			}

			if (server.failing.has(request.nsid) || result === undefined) {
				return Response.json({ error, message: 'nope' }, { status: 400 });
			}

			return Response.json(result);
		},
	});

	return Object.assign(server, { rpc });
};

export type FakeChatServer = ReturnType<typeof createFakeChatServer>;

/** Waits until everything that can finish has finished. */
export const settle = async () => {
	for (let i = 0; i < 10; i++) {
		await new Promise<void>((resolve) => setTimeout(resolve));
	}
};
