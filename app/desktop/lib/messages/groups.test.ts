import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { convos, mergeConvo } from '~/api/stores/convo';
import { mergeProfile, profiles } from '~/api/stores/profiles';

import {
	ALICE,
	BOB,
	CAROL,
	type FakeChatServer,
	ME,
	createFakeChatServer,
	group,
	groupMember,
} from './fake-chat-server';
import { type ChatFirehose, createChatFirehose } from './firehose';
import {
	addGroupMembers,
	canInviteToGroup,
	checkGroupName,
	createGroupCreator,
	describeGroupError,
	getGroupMembers,
	getGroupPermissions,
	leaveGroup,
	lockAndLeaveGroup,
	lockGroup,
	removeGroupMember,
	renameGroup,
	unlockGroup,
} from './groups';

// Leaving shares code with blocking, which needs a signed-in account
vi.mock('~/api/globals/agent', () => ({ multiagent: {} }));

let server: FakeChatServer;
let firehose: ChatFirehose;
let left: string[];

beforeEach(() => {
	for (const store of [convos, profiles]) {
		for (const id in store) {
			delete store[id];
		}
	}

	server = createFakeChatServer();
	firehose = createChatFirehose(server.rpc);
	left = [];

	firehose.emitter.on('left', (id) => void left.push(id));
});

afterEach(() => firehose.destroy());

describe('creating a group', () => {
	it('creates it with a name and the people picked', async () => {
		const create = createGroupCreator({ did: ME, rpc: server.rpc });

		const convo = await create({ name: '  Book club ', members: [ALICE, BOB] });

		expect(server.calls('chat.bsky.group.createGroup').map((r) => r.input)).toEqual([
			{ name: 'Book club', members: [ALICE, BOB] },
		]);
		expect(convo.isGroup).toBe(true);
		expect(convo.name).toBe('Book club');
		expect(convo.owner.value?.did).toBe(ME);
	});

	it('creates only one group when submitted twice', async () => {
		const create = createGroupCreator({ did: ME, rpc: server.rpc });

		const [a, b] = await Promise.all([
			create({ name: 'Book club', members: [ALICE] }),
			create({ name: 'Book club', members: [ALICE] }),
		]);

		expect(a).toBe(b);
		expect(server.calls('chat.bsky.group.createGroup')).toHaveLength(1);
	});

	it("doesn't try again by itself when it fails", async () => {
		server.failing.add('chat.bsky.group.createGroup');
		const create = createGroupCreator({ did: ME, rpc: server.rpc });

		await expect(create({ name: 'Book club', members: [ALICE] })).rejects.toThrow();
		expect(server.calls('chat.bsky.group.createGroup')).toHaveLength(1);
	});
});

describe('what the viewer can do in a group', () => {
	const owned = [groupMember(ME, 'owner'), groupMember(ALICE), groupMember(BOB)];

	it('lets only the owner manage it', () => {
		expect(getGroupPermissions(mergeConvo(ME, group('g', { members: owned })))).toEqual({
			isOwner: true,
			canEdit: true,
			canRemoveMembers: true,
			canLock: true,
			canUnlock: false,
		});

		expect(getGroupPermissions(mergeConvo(ME, group('h')))).toEqual({
			isOwner: false,
			canEdit: false,
			canRemoveMembers: false,
			canLock: false,
			canUnlock: false,
		});
	});

	it('lets the owner unlock a group they locked, but not change it while locked', () => {
		const convo = mergeConvo(ME, group('g', { members: owned }, { lockStatus: 'locked' }));

		expect(getGroupPermissions(convo)).toMatchObject({ canEdit: false, canLock: false, canUnlock: true });
	});

	it("doesn't offer unlocking a lock forced by moderation, or a permanent one", () => {
		const forced = group(
			'g',
			{ members: owned },
			{ lockStatus: 'locked', lockStatusModerationOverride: true },
		);
		const permanent = group('h', { members: owned }, { lockStatus: 'locked-permanently' });

		expect(getGroupPermissions(mergeConvo(ME, forced)).canUnlock).toBe(false);
		expect(getGroupPermissions(mergeConvo(ME, permanent)).canUnlock).toBe(false);
	});
});

describe('running a group', () => {
	const setup = (info?: Parameters<typeof group>[2]) => {
		const view = group(
			'g',
			{ members: [groupMember(ME, 'owner'), groupMember(ALICE)] },
			{ memberCount: 2, ...info },
		);
		server.convos.push(view);

		const convo = mergeConvo(ME, view);
		return { rpc: server.rpc, firehose, convo };
	};

	it('renames it', async () => {
		const context = setup();

		await renameGroup(context, ' Reading circle ');

		expect(server.calls('chat.bsky.group.editGroup').map((r) => r.input)).toEqual([
			{ convoId: 'g', name: 'Reading circle' },
		]);
		expect(context.convo.name).toBe('Reading circle');
	});

	it('adds and removes people', async () => {
		const context = setup();

		await addGroupMembers(context, [BOB, CAROL]);
		expect(context.convo.memberCount).toBe(4);

		await removeGroupMember(context, BOB);
		expect(server.calls('chat.bsky.group.removeMembers').map((r) => r.input)).toEqual([
			{ convoId: 'g', members: [BOB] },
		]);
		expect(context.convo.memberCount).toBe(3);
		expect(context.convo.recipients.value.map((p) => p.did)).toEqual([ALICE, CAROL]);
	});

	it('locks and unlocks it', async () => {
		const context = setup();

		await lockGroup(context);
		expect(context.convo.lockStatus).toBe('locked');

		await unlockGroup(context);
		expect(context.convo.lockStatus).toBe('unlocked');
	});

	it('lists every member with their role, page by page', async () => {
		const context = setup();
		server.pageSize = 1;

		const first = await getGroupMembers(context, undefined);
		const second = await getGroupMembers(context, first.cursor);

		expect([...first.members, ...second.members].map((m) => [m.profile.did, m.role])).toEqual([
			[ME, 'owner'],
			[ALICE, 'standard'],
		]);
		expect(second.cursor).toBeUndefined();
	});
});

describe('leaving a group', () => {
	const setup = (members = [groupMember(ME, 'owner'), groupMember(ALICE)]) => {
		const view = group('g', { members });
		server.convos.push(view);

		return { rpc: server.rpc, firehose, convo: mergeConvo(ME, view) };
	};

	it('leaves a group someone else owns', async () => {
		expect(await leaveGroup(setup([groupMember(ALICE, 'owner'), groupMember(ME)]))).toBe('left');
		expect(left).toEqual(['g']);
	});

	it("says when the owner has to lock it first, and doesn't leave", async () => {
		expect(await leaveGroup(setup())).toBe('owner-must-lock');
		expect(left).toEqual([]);
	});

	it('locks it and leaves', async () => {
		const context = setup();

		await lockAndLeaveGroup(context);

		expect(server.requests.filter((r) => r.input).map((r) => r.nsid)).toEqual([
			'chat.bsky.convo.lockConvo',
			'chat.bsky.convo.leaveConvo',
		]);
		expect(left).toEqual(['g']);
	});

	it("doesn't try to leave if locking fails", async () => {
		server.failing.add('chat.bsky.convo.lockConvo');

		await expect(lockAndLeaveGroup(setup())).rejects.toThrow();
		expect(server.calls('chat.bsky.convo.leaveConvo')).toEqual([]);
	});
});

describe('explaining what went wrong', () => {
	const failWith = async (error: string) => {
		server.failing.add('chat.bsky.group.createGroup');
		server.error = error;

		try {
			await createGroupCreator({ did: ME, rpc: server.rpc })({ name: 'x', members: [ALICE] });
		} catch (err) {
			return describeGroupError(err);
		}
	};

	it.each([
		['NotFollowedBySender', "Some of these people don't follow you, so you can't add them."],
		['UserForbidsGroups', "Some of these people don't allow being added to groups."],
		['MemberLimitReached', 'This group is full.'],
		['NewAccountCannotCreateGroup', 'Your account is too new to create groups. Try again later.'],
		['BlockedActor', "You can't add someone you've blocked."],
		['BlockedSubject', "You can't add someone who has blocked you."],
		['ConvoLocked', 'This group is locked.'],
	])('explains %s plainly', async (error, text) => {
		expect(await failWith(error)).toBe(text);
	});

	it('falls back to a general message', async () => {
		expect(await failWith('SomethingNew')).toBe('Something went wrong, try again.');
		expect(describeGroupError(new TypeError('Failed to fetch'))).toBe('Something went wrong, try again.');
	});
});

describe('who can be added to a group', () => {
	const profile = (allowGroupInvites: string | undefined, followsMe = false, extra?: object) => {
		return mergeProfile(ME, {
			did: ALICE,
			handle: 'alice.test',
			associated: { chat: { allowIncoming: 'all', allowGroupInvites } },
			viewer: followsMe ? { followedBy: `at://${ALICE}/app.bsky.graph.follow/1` } : {},
			...extra,
		});
	};

	it('follows what they allow', () => {
		expect(canInviteToGroup(profile('all'))).toBe(true);
		expect(canInviteToGroup(profile('none', true))).toBe(false);
		expect(canInviteToGroup(profile('following'))).toBe(false);
		expect(canInviteToGroup(profile('following', true))).toBe(true);
	});

	it("leaves it to the server when we don't know", () => {
		expect(canInviteToGroup(profile(undefined))).toBe(true);
	});

	it("doesn't offer yourself, or someone either of you blocked", () => {
		expect(canInviteToGroup(mergeProfile(ME, { did: ME, handle: 'me.test' }))).toBe(false);
		expect(canInviteToGroup(profile('all', true, { did: BOB, viewer: { blockedBy: true } }))).toBe(false);
		expect(
			canInviteToGroup(
				profile('all', true, { did: CAROL, viewer: { blocking: `at://${ME}/app.bsky.graph.block/1` } }),
			),
		).toBe(false);
	});
});

describe('group names', () => {
	it('needs a name of up to 50 characters', () => {
		expect(checkGroupName('Book club')).toBeUndefined();
		expect(checkGroupName('   ')).toBe('Give the group a name.');
		expect(checkGroupName('x'.repeat(50))).toBeUndefined();
		expect(checkGroupName('x'.repeat(51))).toBe('Names can be up to 50 characters.');
	});

	it('counts an emoji as one character', () => {
		expect(checkGroupName('😀'.repeat(50))).toBeUndefined();
	});

	it('also stays within what the server stores', () => {
		// 25 bytes each, so 50 of them are over the 500-byte limit
		expect(checkGroupName('👨‍👩‍👧‍👦'.repeat(20))).toBeUndefined();
		expect(checkGroupName('👨‍👩‍👧‍👦'.repeat(21))).toBe('That name is too long.');
	});
});
