import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { convos, mergeConvo } from '~/api/stores/convo';

import { type ChannelListing, type ChannelListingSource, createChannelListing } from './channel-listing';
import { type ConvoRefresher, createConvoRefresher } from './convo-refresher';
import {
	ALICE,
	BOB,
	CAROL,
	type FakeChatServer,
	ME,
	createFakeChatServer,
	direct,
	group,
	groupMember,
	member,
	message,
	settle,
	systemMessage,
} from './fake-chat-server';
import { type ChatFirehose, type ConvoEvent, createChatFirehose } from './firehose';

// Node gets the server build, where effects don't run.
// @ts-expect-error: no types for this path
vi.mock('solid-js', () => import('solid-js/dist/solid.js'));

let server: FakeChatServer;
let firehose: ChatFirehose;
let refresher: ConvoRefresher;
let listings: ChannelListing[];

beforeEach(async () => {
	for (const id in convos) {
		delete convos[id];
	}

	server = createFakeChatServer();
	firehose = createChatFirehose(server.rpc);
	refresher = createConvoRefresher({ did: ME, rpc: server.rpc, firehose });
	listings = [];

	firehose.init();
	await settle();
});

afterEach(() => {
	listings.forEach((listing) => listing.destroy());
	refresher.destroy();
	firehose.destroy();
});

const open = async (source: ChannelListingSource, fetchLimit?: number) => {
	const listing = createChannelListing({ did: ME, rpc: server.rpc, firehose, refresher, source, fetchLimit });
	listings.push(listing);

	listing.mount();
	await settle();

	return listing;
};

const receive = async (...events: ConvoEvent[]) => {
	server.logs.push(...events);
	firehose.poll();
	await settle();
};

const ids = (listing: ChannelListing) => listing.channels().map((convo) => convo.id);

const created = (
	convoId: string,
	msg: ReturnType<typeof message>,
	extra?: { relatedProfiles: ReturnType<typeof member>[] },
): ConvoEvent => {
	return { $type: 'chat.bsky.convo.defs#logCreateMessage', convoId, rev: msg.rev, message: msg, ...extra };
};

describe('what each list holds', () => {
	it('keeps requests out of the inbox, and the inbox out of requests', async () => {
		server.convos = [direct('a'), direct('b', { status: 'request' }), group('c', { status: 'request' })];

		expect(ids(await open('inbox'))).toEqual(['a']);
		expect(ids(await open('requests'))).toEqual(['b', 'c']);
	});

	it("leaves out the viewer's own requests to join a group", async () => {
		server.joinRequests = [{ $type: 'chat.bsky.group.defs#joinRequestConvoView', convoId: 'z' }];
		server.convos = [direct('b', { status: 'request' })];

		expect(ids(await open('requests'))).toEqual(['b']);
	});
});

const began = (convoId: string): ConvoEvent => {
	return { $type: 'chat.bsky.convo.defs#logBeginConvo', convoId, rev: '2' };
};

describe('when a request is accepted', () => {
	const accepted: ConvoEvent = { $type: 'chat.bsky.convo.defs#logAcceptConvo', convoId: 'b', rev: '2' };

	it('moves from requests to the top of the inbox', async () => {
		server.convos = [direct('a'), direct('b', { status: 'request' })];
		const inbox = await open('inbox');
		const requests = await open('requests');

		server.convos[1].status = 'accepted';
		await receive(accepted);

		expect(ids(inbox)).toEqual(['b', 'a']);
		expect(inbox.channels()[0].isRequest).toBe(false);
		expect(ids(requests)).toEqual([]);
	});

	it('moves right away when accepted here, and only once', async () => {
		server.convos = [direct('a'), direct('b', { status: 'request' })];
		const inbox = await open('inbox');
		const requests = await open('requests');

		firehose.emitter.emit('accepted', 'b');
		expect(ids(inbox)).toEqual(['b', 'a']);
		expect(ids(requests)).toEqual([]);

		await receive(accepted);
		expect(ids(inbox)).toEqual(['b', 'a']);
	});

	it("doesn't turn back into a request when older data arrives late", async () => {
		const before = direct('b', { status: 'request', rev: '1' });
		server.convos = [before];
		const requests = await open('requests');
		const [convo] = requests.channels();

		await receive({ ...accepted, rev: '2' });
		mergeConvo(ME, before);
		expect(convo.isRequest).toBe(false);

		// They left since, and got a new request
		mergeConvo(ME, { ...before, rev: '3' });
		expect(convo.isRequest).toBe(true);
	});

	it("gets added to the inbox even if the request hasn't been loaded", async () => {
		const inbox = await open('inbox');

		server.convos = [direct('b')];
		await receive(accepted);

		expect(ids(inbox)).toEqual(['b']);
	});
});

describe('when a conversation is left', () => {
	it('goes from either list', async () => {
		server.convos = [direct('a'), direct('b', { status: 'request' }), direct('c', { status: 'request' })];
		const inbox = await open('inbox');
		const requests = await open('requests');

		firehose.emitter.emit('left', 'b');
		expect(ids(requests)).toEqual(['c']);

		await receive(
			{ $type: 'chat.bsky.convo.defs#logLeaveConvo', convoId: 'b', rev: '2' },
			{ $type: 'chat.bsky.convo.defs#logLeaveConvo', convoId: 'a', rev: '3' },
		);
		expect(ids(requests)).toEqual(['c']);
		expect(ids(inbox)).toEqual([]);
	});

	it("doesn't come back from a lookup that was still going", async () => {
		const inbox = await open('inbox');
		server.convos = [direct('a')];

		let release!: () => void;
		server.before = ({ nsid }) => {
			if (nsid === 'chat.bsky.convo.getConvo') {
				return new Promise<void>((resolve) => (release = resolve));
			}
		};

		await receive(created('a', message('5', ALICE)));
		await receive({ $type: 'chat.bsky.convo.defs#logLeaveConvo', convoId: 'a', rev: '6' });
		release();
		await settle();

		expect(ids(inbox)).toEqual([]);
	});
});

describe('when something new comes in', () => {
	it('puts a new request in requests only, with one lookup', async () => {
		server.convos = [direct('a')];
		const inbox = await open('inbox');
		const requests = await open('requests');

		server.convos.push(direct('b', { status: 'request', lastMessage: message('5', ALICE) }));
		await receive(began('b'), created('b', message('5', ALICE)));

		expect(ids(inbox)).toEqual(['a']);
		expect(inbox.hasNew()).toBe(false);
		expect(ids(requests)).toEqual(['b']);
		expect(server.calls('chat.bsky.convo.getConvo')).toHaveLength(1);
	});

	it("doesn't look up conversations it knows to be in the other list", async () => {
		server.convos = [direct('a'), direct('b', { status: 'request' })];
		const inbox = await open('inbox');
		const requests = await open('requests');

		await receive(created('a', message('5', ALICE)), created('b', message('6', ALICE)));

		expect(server.calls('chat.bsky.convo.getConvo')).toEqual([]);
		expect([ids(inbox), ids(requests)]).toEqual([['a'], ['b']]);
	});

	it('shows a conversation as a request if it comes back after being left', async () => {
		server.convos = [direct('a')];
		const inbox = await open('inbox');
		const requests = await open('requests');

		firehose.emitter.emit('left', 'a');
		server.convos = [direct('a', { status: 'request', rev: '5' })];
		await receive(created('a', message('5', ALICE)));

		expect([ids(inbox), ids(requests)]).toEqual([[], ['a']]);
	});

	it('puts a new message from an accepted conversation in the inbox', async () => {
		server.convos = [direct('a')];
		const inbox = await open('inbox');
		const requests = await open('requests');

		server.convos.push(direct('b', { lastMessage: message('5', ALICE), unreadCount: 1 }));
		await receive(created('b', message('5', ALICE)));

		expect(ids(inbox)).toEqual(['b', 'a']);
		expect(inbox.channels()[0].unread.value).toBe(true);
		expect(ids(requests)).toEqual([]);
	});

	it('adds a group joined elsewhere, but not a direct conversation without messages', async () => {
		const inbox = await open('inbox');

		server.convos = [group('g'), direct('d')];
		await receive(began('g'), began('d'));

		expect(ids(inbox)).toEqual(['g']);
	});

	it('offers a refresh if the lookup fails', async () => {
		const inbox = await open('inbox');

		server.failing.add('chat.bsky.convo.getConvo');
		await receive(created('b', message('5', ALICE)));

		expect(ids(inbox)).toEqual([]);
		expect(inbox.hasNew()).toBe(true);
	});

	it("doesn't list a conversation twice when its page loads later", async () => {
		server.convos = [direct('a'), direct('b'), direct('c')];
		const inbox = await open('inbox', 1);
		await receive(created('b', message('5', ALICE)));
		expect(ids(inbox)).toEqual(['b', 'a']);

		await inbox.doLoadDownwards();
		await inbox.doLoadDownwards();
		expect(ids(inbox)).toEqual(['b', 'a', 'c']);
	});
});

describe('group changes', () => {
	it('keeps the name, member count and lock up to date', async () => {
		server.convos = [group('g')];
		const [convo] = (await open('inbox')).channels();
		expect([convo.name, convo.memberCount, convo.lockStatus]).toEqual(['Book club', 3, 'unlocked']);

		const last = systemMessage('7', {
			$type: 'chat.bsky.convo.defs#systemMessageDataLockConvo',
			lockedBy: { did: ALICE },
		});

		server.convos = [
			group('g', { lastMessage: last }, { name: 'Film club', memberCount: 4, lockStatus: 'locked' }),
		];
		await receive({
			$type: 'chat.bsky.convo.defs#logLockConvo',
			convoId: 'g',
			rev: '7',
			message: last,
			relatedProfiles: [],
		});

		expect([convo.name, convo.memberCount, convo.lockStatus]).toEqual(['Film club', 4, 'locked']);
		expect(convo.lastMessage.value?.id).toBe('7');
	});

	it('keeps the join link and the count of join requests up to date', async () => {
		const owned = { members: [groupMember(ME, 'owner'), groupMember(ALICE)] };
		server.convos = [group('g', owned)];
		const [convo] = (await open('inbox')).channels();

		const joinLink = {
			code: 'abc',
			createdAt: '2026-12-10T12:00:00.000Z',
			enabledStatus: 'enabled',
			joinRule: 'anyone',
			requireApproval: true,
		};

		server.convos = [group('g', owned, { joinLink, joinRequestCount: 1 })];
		await receive({
			$type: 'chat.bsky.convo.defs#logIncomingJoinRequest',
			convoId: 'g',
			rev: '5',
			member: member(BOB),
		});

		expect(convo.group?.joinRequestCount).toBe(1);
		expect(convo.group?.joinLink?.code).toBe('abc');

		server.convos = [group('g', owned, { joinLink, joinRequestCount: 0 })];
		await receive({
			$type: 'chat.bsky.convo.defs#logWithdrawIncomingJoinRequest',
			convoId: 'g',
			rev: '6',
			member: member(BOB),
		});

		expect(convo.group?.joinRequestCount).toBe(0);
	});

	it("doesn't undo a newer message with an older refresh", async () => {
		server.convos = [group('g', { lastMessage: message('3', BOB) })];
		const [convo] = (await open('inbox')).channels();

		let release!: () => void;
		server.before = ({ nsid }) => {
			if (nsid === 'chat.bsky.convo.getConvo') {
				return new Promise<void>((resolve) => (release = resolve));
			}
		};

		await receive({
			$type: 'chat.bsky.convo.defs#logEditGroup',
			convoId: 'g',
			rev: '4',
			message: systemMessage('4', { $type: 'chat.bsky.convo.defs#systemMessageDataEditGroup' }),
		});
		await receive(created('g', message('5', BOB)));
		release();
		await settle();

		expect(convo.lastMessage.value?.id).toBe('5');
		expect(convo.unread.value).toBe(true);
	});

	it('knows who sent the last message, even if the group left them out', async () => {
		server.convos = [group('g')];
		const [convo] = (await open('inbox')).channels();

		await receive(created('g', message('5', CAROL), { relatedProfiles: [member(CAROL)] }));

		expect(convo.recipients.value.map((r) => r.displayName.value)).toEqual(['Alice', 'Bob', 'Carol']);
	});

	it('only treats the owner as the owner', async () => {
		server.convos = [
			group('g', { members: [groupMember(BOB), groupMember(ALICE, 'owner'), groupMember(ME)] }),
			group('h', { members: [groupMember(BOB), groupMember(ME)] }),
		];
		const [g, h] = (await open('inbox')).channels();

		expect(g.owner.value?.did).toBe(ALICE);
		expect(h.owner.value).toBeUndefined();
	});
});

it('can be loaded again after failing', async () => {
	server.convos = [direct('b', { status: 'request' })];
	server.failing.add('chat.bsky.convo.listConvoRequests');
	const requests = await open('requests');
	expect(requests.failed()).toBeDefined();

	server.failing.clear();
	await requests.doLoadDownwards();

	expect(requests.failed()).toBeUndefined();
	expect(ids(requests)).toEqual(['b']);
});
