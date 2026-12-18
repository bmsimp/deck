import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type SignalizedConvo, convos, mergeConvo } from '~/api/stores/convo';
import { profiles } from '~/api/stores/profiles';

import {
	ALICE,
	BOB,
	type FakeChatServer,
	ME,
	createFakeChatServer,
	direct,
	group,
	groupMember,
	member,
	settle,
} from './fake-chat-server';
import { type ChatFirehose, createChatFirehose } from './firehose';
import { acceptRequest, blockAndLeave, getReportedProfile, leaveConvo } from './requests';

const pds = vi.hoisted(() => ({ records: [] as any[], fails: false }));

vi.mock('~/api/globals/agent', () => ({
	multiagent: {
		connect: async () => ({
			rpc: {
				async post(nsid: string, { input }: any) {
					if (pds.fails) {
						return { ok: false, status: 500, data: { error: 'Oops' }, headers: new Headers() };
					}

					pds.records.push([nsid, input.collection, input.record.subject]);
					return { ok: true, status: 200, data: { uri: 'at://block' }, headers: new Headers() };
				},
			},
		}),
	},
}));

let server: FakeChatServer;
let firehose: ChatFirehose;
let local: string[];

beforeEach(async () => {
	for (const store of [convos, profiles]) {
		for (const id in store) {
			delete store[id];
		}
	}

	pds.records = [];
	pds.fails = false;

	server = createFakeChatServer();
	firehose = createChatFirehose(server.rpc);
	local = [];

	firehose.emitter.on('accepted', (id) => void local.push(`accepted ${id}`));
	firehose.emitter.on('left', (id) => void local.push(`left ${id}`));
});

afterEach(() => firehose.destroy());

const context = (convo: SignalizedConvo) => ({ rpc: server.rpc, firehose, convo });
const request = () => mergeConvo(ME, direct('a', { status: 'request' }));

const writes = () => {
	return server.requests
		.filter((r) => r.input)
		.map((r) => `${r.nsid.slice('chat.bsky.convo.'.length)} ${r.input.convoId}`);
};

it('accepts a request', async () => {
	await acceptRequest(context(request()));

	expect(writes()).toEqual(['acceptConvo a']);
	expect(local).toEqual(['accepted a']);
});

it('leaves everything as it was if accepting or leaving fails', async () => {
	server.failing.add('chat.bsky.convo.acceptConvo').add('chat.bsky.convo.leaveConvo');

	await expect(acceptRequest(context(request()))).rejects.toThrow();
	await expect(leaveConvo(context(request()))).rejects.toThrow();

	expect(local).toEqual([]);
});

it('declines by leaving, without blocking anyone', async () => {
	await leaveConvo(context(request()));
	await settle();

	expect(writes()).toEqual(['leaveConvo a']);
	expect(local).toEqual(['left a']);
	expect(pds.records).toEqual([]);
});

describe('who a request is from', () => {
	it('is the other person, or the owner of the group', () => {
		expect(getReportedProfile(request())?.did).toBe(ALICE);

		const members = [groupMember(BOB), groupMember(ALICE, 'owner'), groupMember(ME)];
		expect(getReportedProfile(mergeConvo(ME, group('g', { members })))?.did).toBe(ALICE);
	});

	it('is nobody if the owner left, or the account is gone', () => {
		const members = [groupMember(BOB), groupMember(ME)];
		expect(getReportedProfile(mergeConvo(ME, group('g', { members })))).toBeUndefined();

		const gone = member(ALICE, { handle: 'missing.invalid' });
		expect(getReportedProfile(mergeConvo(ME, direct('a', { members: [member(ME), gone] })))).toBeUndefined();
	});
});

describe('blocking and leaving', () => {
	const run = (convo: SignalizedConvo) => blockAndLeave(context(convo), getReportedProfile(convo)!);

	it('does both', async () => {
		const convo = request();

		expect(await run(convo)).toEqual({ blocked: true, left: true });
		expect(pds.records).toEqual([['com.atproto.repo.createRecord', 'app.bsky.graph.block', ALICE]]);
		expect(writes()).toEqual(['leaveConvo a']);
		expect(convo.recipients.value[0].viewer.blocking.value).toBe('at://block');
	});

	it('says which one failed, and still does the other', async () => {
		pds.fails = true;
		const convo = request();
		expect(await run(convo)).toEqual({ blocked: false, left: true });
		expect(convo.recipients.value[0].viewer.blocking.value).toBeUndefined();

		pds.fails = false;
		server.failing.add('chat.bsky.convo.leaveConvo');
		expect(await run(convo)).toEqual({ blocked: true, left: false });
	});

	it("doesn't block someone twice", async () => {
		const blocked = member(ALICE, { viewer: { blocking: `at://${ME}/app.bsky.graph.block/1` } });
		const convo = mergeConvo(ME, direct('a', { status: 'request', members: [member(ME), blocked] }));

		expect(await run(convo)).toEqual({ blocked: true, left: true });
		expect(pds.records).toEqual([]);
	});
});
