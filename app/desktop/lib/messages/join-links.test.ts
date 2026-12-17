import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { convos, mergeConvo } from '~/api/stores/convo';
import { profiles } from '~/api/stores/profiles';

import {
	ALICE,
	BOB,
	CAROL,
	type FakeChatServer,
	ME,
	createFakeChatServer,
	group,
	groupMember,
	joinLinkPreview,
	joinRequest,
} from './fake-chat-server';
import { type ChatFirehose, createChatFirehose } from './firehose';
import { describeGroupError } from './groups';
import {
	approveJoinRequest,
	createJoinLink,
	editJoinLink,
	formatJoinRequestCount,
	getJoinLinkPreview,
	getJoinLinkState,
	getJoinLinkUrl,
	getJoinRequests,
	markJoinRequestsRead,
	rejectJoinRequest,
	requestToJoin,
	setJoinLinkEnabled,
	withdrawJoinRequest,
} from './join-links';

// Group errors share code with leaving, which needs a signed-in account
vi.mock('~/api/globals/agent', () => ({ multiagent: {} }));

let server: FakeChatServer;
let firehose: ChatFirehose;

beforeEach(() => {
	for (const store of [convos, profiles]) {
		for (const id in store) {
			delete store[id];
		}
	}

	server = createFakeChatServer();
	firehose = createChatFirehose(server.rpc);
});

afterEach(() => firehose.destroy());

const ownGroup = (info?: Parameters<typeof group>[2]) => {
	const view = group('g', { members: [groupMember(ME, 'owner'), groupMember(ALICE)] }, info);
	server.convos.push(view);

	return { rpc: server.rpc, convo: mergeConvo(ME, view) };
};

describe('managing the join link', () => {
	it('creates a link with the settings chosen, and gives its address', async () => {
		const context = ownGroup();

		await createJoinLink(context, { joinRule: 'followedByOwner', requireApproval: true });

		expect(server.calls('chat.bsky.group.createJoinLink').map((r) => r.input)).toEqual([
			{ convoId: 'g', joinRule: 'followedByOwner', requireApproval: true },
		]);
		expect(context.convo.group?.joinLink).toMatchObject({
			code: 'code1',
			enabledStatus: 'enabled',
			joinRule: 'followedByOwner',
			requireApproval: true,
		});
		expect(getJoinLinkUrl('code1')).toBe('https://bsky.app/chat/code1');
	});

	it('changes its settings, turns it off and back on', async () => {
		const context = ownGroup();
		await createJoinLink(context, { joinRule: 'anyone', requireApproval: false });

		await editJoinLink(context, { requireApproval: true });
		expect(server.calls('chat.bsky.group.editJoinLink').map((r) => r.input)).toEqual([
			{ convoId: 'g', requireApproval: true },
		]);
		expect(context.convo.group?.joinLink).toMatchObject({ joinRule: 'anyone', requireApproval: true });

		await setJoinLinkEnabled(context, false);
		expect(context.convo.group?.joinLink?.enabledStatus).toBe('disabled');

		await setJoinLinkEnabled(context, true);
		expect(context.convo.group?.joinLink?.enabledStatus).toBe('enabled');
		expect(server.requests.filter((r) => r.input).map((r) => r.nsid)).toEqual([
			'chat.bsky.group.createJoinLink',
			'chat.bsky.group.editJoinLink',
			'chat.bsky.group.disableJoinLink',
			'chat.bsky.group.enableJoinLink',
		]);
	});
});

describe('answering join requests', () => {
	it('counts them, up to "20+"', () => {
		expect(formatJoinRequestCount(ownGroup().convo)).toBeUndefined();
		expect(formatJoinRequestCount(ownGroup({ joinRequestCount: 0 }).convo)).toBeUndefined();
		expect(formatJoinRequestCount(ownGroup({ joinRequestCount: 3 }).convo)).toBe('3');
		expect(formatJoinRequestCount(ownGroup({ joinRequestCount: 20 }).convo)).toBe('20');
		// The server stops counting at 21
		expect(formatJoinRequestCount(ownGroup({ joinRequestCount: 21 }).convo)).toBe('20+');
	});

	it('lists who asked to join, page by page', async () => {
		const context = ownGroup();
		server.joinRequestViews = [joinRequest('g', BOB), joinRequest('g', CAROL)];
		server.pageSize = 1;

		const first = await getJoinRequests(context, undefined);
		const second = await getJoinRequests(context, first.cursor);

		expect([...first.requests, ...second.requests].map((r) => r.profile.displayName.value)).toEqual([
			'Bob',
			'Carol',
		]);
		expect(first.requests[0].requestedAt).toBe('2026-12-10T12:00:00.000Z');
		expect(second.cursor).toBeUndefined();
	});

	it('lets someone in, and someone else not', async () => {
		const context = ownGroup({ memberCount: 2, joinRequestCount: 2 });
		server.joinRequestViews = [joinRequest('g', BOB), joinRequest('g', CAROL)];

		await approveJoinRequest(context, BOB);
		expect(server.calls('chat.bsky.group.approveJoinRequest').map((r) => r.input)).toEqual([
			{ convoId: 'g', member: BOB },
		]);
		expect(context.convo.memberCount).toBe(3);
		expect(formatJoinRequestCount(context.convo)).toBe('1');

		await rejectJoinRequest(context, CAROL);
		expect(server.calls('chat.bsky.group.rejectJoinRequest').map((r) => r.input)).toEqual([
			{ convoId: 'g', member: CAROL },
		]);
		expect(context.convo.memberCount).toBe(3);
		expect(formatJoinRequestCount(context.convo)).toBeUndefined();
	});

	it('marks them as seen', async () => {
		const context = ownGroup();

		await markJoinRequestsRead(context);

		expect(server.calls('chat.bsky.group.updateJoinRequestsRead').map((r) => r.input)).toEqual([
			{ convoId: 'g' },
		]);
	});
});

describe('joining from a link', () => {
	const context = () => ({ did: ME, rpc: server.rpc });

	it('offers to join, or to ask, depending on the link', () => {
		expect(getJoinLinkState(joinLinkPreview('a'))).toEqual({ kind: 'open', action: 'Join', convoId: 'g' });
		expect(getJoinLinkState(joinLinkPreview('a', { requireApproval: true }))).toEqual({
			kind: 'open',
			action: 'Request to join',
			convoId: 'g',
		});
		expect(
			getJoinLinkState(joinLinkPreview('a', { viewer: { requestedAt: '2026-12-10T12:00:00.000Z' } })),
		).toEqual({ kind: 'pending', convoId: 'g' });
		expect(getJoinLinkState(joinLinkPreview('a', { convo: group('g') }))).toEqual({
			kind: 'member',
			convoId: 'g',
		});
		expect(
			getJoinLinkState({ $type: 'chat.bsky.group.defs#disabledJoinLinkPreviewView', code: 'a' }),
		).toEqual({ kind: 'disabled' });
		expect(getJoinLinkState({ $type: 'chat.bsky.group.defs#invalidJoinLinkPreviewView', code: 'a' })).toEqual(
			{ kind: 'invalid' },
		);
	});

	it('joins straight away when the owner lets anyone in', async () => {
		server.joinLinkPreviews = [joinLinkPreview('a')];

		const result = await requestToJoin(context(), 'a');

		expect(server.calls('chat.bsky.group.requestJoin').map((r) => r.input)).toEqual([{ code: 'a' }]);
		expect(result.status).toBe('joined');
		expect(result.status === 'joined' && result.convo?.id).toBe('g');
		expect(getJoinLinkState(await getJoinLinkPreview(context(), 'a'))).toMatchObject({ kind: 'member' });
	});

	it('asks to join, then takes it back', async () => {
		server.joinLinkPreviews = [joinLinkPreview('a', { requireApproval: true })];

		expect(await requestToJoin(context(), 'a')).toEqual({ status: 'pending' });
		expect(getJoinLinkState(await getJoinLinkPreview(context(), 'a'))).toMatchObject({ kind: 'pending' });

		await withdrawJoinRequest(context(), 'g');

		expect(server.calls('chat.bsky.group.withdrawJoinRequest').map((r) => r.input)).toEqual([
			{ convoId: 'g' },
		]);
		expect(getJoinLinkState(await getJoinLinkPreview(context(), 'a'))).toMatchObject({ kind: 'open' });
	});

	it.each([
		['FollowRequired', 'Only people the owner follows can join this group.'],
		['LinkDisabled', 'This invite link is turned off.'],
		['InvalidCode', "This invite link doesn't work anymore."],
		['MemberLimitReached', 'This group is full.'],
		['UserKicked', "You were removed from this group, so you can't join it again."],
		['ConvoLocked', 'This group is locked.'],
	])('explains %s plainly', async (error, text) => {
		server.joinLinkPreviews = [joinLinkPreview('a')];
		server.failing.add('chat.bsky.group.requestJoin');
		server.error = error;

		const err = await requestToJoin(context(), 'a').catch((err) => err);

		expect(describeGroupError(err)).toBe(text);
	});
});
