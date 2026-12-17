import { createRoot } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseRt } from '~/api/richtext/composer';
import { convos, mergeConvo } from '~/api/stores/convo';
import { profiles } from '~/api/stores/profiles';

import { type Channel, type Entry, EntryType, createChannel } from './channel';
import {
	ALICE,
	BOB,
	CAROL,
	type FakeChatServer,
	ME,
	createFakeChatServer,
	direct,
	group,
	member,
	message,
	settle,
	systemMessage,
} from './fake-chat-server';
import { type ChatFirehose, type ConvoEvent, createChatFirehose } from './firehose';

// Node gets the server build, where effects don't run.
// @ts-expect-error: no types for this path
vi.mock('solid-js', () => import('solid-js/dist/solid.js'));

vi.mock('~/api/globals/agent', () => ({ multiagent: { connect: async () => ({}) } }));

let server: FakeChatServer;
let firehose: ChatFirehose;
let channel: Channel;
let entries: () => Entry[];
let dispose: () => void;

beforeEach(async () => {
	for (const store of [convos, profiles]) {
		for (const id in store) {
			delete store[id];
		}
	}

	server = createFakeChatServer();
	firehose = createChatFirehose(server.rpc);

	firehose.init();
	await settle();
});

afterEach(() => {
	dispose();
	channel.destroy();
	firehose.destroy();
});

const open = async () => {
	channel = createChannel({ channelId: 'g', did: ME, rpc: server.rpc, firehose });

	createRoot((destroy) => {
		dispose = destroy;
		entries = channel.mount({ unread: () => undefined, atBottom: () => true }).entries;
	});

	await settle();
};

const receive = async (...events: ConvoEvent[]) => {
	server.logs.push(...events);
	firehose.poll();
	await settle();
};

const joined = (id: string, extra?: Parameters<typeof systemMessage>[2]) => {
	return systemMessage(
		id,
		{
			$type: 'chat.bsky.convo.defs#systemMessageDataMemberJoin',
			member: { did: CAROL },
			role: 'standard',
		},
		extra,
	);
};

/** Entries in short, `+` marks where a run of messages starts and `.` where it ends */
const outline = () => {
	return entries().map((entry) => {
		switch (entry.type) {
			case EntryType.MESSAGE:
				return `${entry.head ? '+' : ''}${entry.message.id}${entry.tail ? '' : '.'}`;
			case EntryType.SYSTEM:
				return `system ${entry.message.id}`;
			case EntryType.DIVIDER:
				return `date ${entry.date.slice(0, 10)}`;
		}
	});
};

describe('system messages', () => {
	it('shows them between messages, and they split up a run from one sender', async () => {
		server.messages = [message('1', ALICE), message('2', ALICE), joined('3'), message('4', ALICE)];
		await open();

		expect(outline()).toEqual(['date 2026-12-10', '+1', '2.', 'system 3', '+4.']);
	});

	it('adds them as they happen', async () => {
		server.messages = [message('1', ALICE)];
		await open();

		await receive(
			{
				$type: 'chat.bsky.convo.defs#logMemberJoin',
				convoId: 'g',
				rev: '3',
				message: joined('3'),
				relatedProfiles: [member(CAROL)],
			},
			// This one carries a message too, but it isn't a new one
			{ $type: 'chat.bsky.convo.defs#logReadConvo', convoId: 'g', rev: '4', message: joined('3') },
		);

		expect(outline()).toEqual(['date 2026-12-10', '+1.', 'system 3']);
		expect(channel.getProfile(CAROL)?.displayName.value).toBe('Carol');
	});

	it('still shows the date when the day changes around them', async () => {
		const nextDay = { sentAt: '2026-12-12T12:00:00.000Z' };
		const later = { sentAt: '2026-12-14T12:00:00.000Z' };

		server.messages = [message('1', ALICE), joined('2', nextDay), message('3', ALICE, later)];
		await open();

		expect(outline()).toEqual([
			'date 2026-12-10',
			'+1.',
			'date 2026-12-12',
			'system 2',
			'date 2026-12-14',
			'+3.',
		]);
	});
});

describe('who sent a message', () => {
	it('knows senders from the history and from new messages', async () => {
		server.messages = [message('1', BOB)];
		server.relatedProfiles = [member(BOB)];
		await open();

		expect(channel.getProfile(BOB)?.displayName.value).toBe('Bob');
		expect(channel.getProfile(CAROL)).toBeUndefined();

		await receive({
			$type: 'chat.bsky.convo.defs#logCreateMessage',
			convoId: 'g',
			rev: '2',
			message: message('2', CAROL),
			relatedProfiles: [member(CAROL)],
		});

		expect(outline()).toEqual(['date 2026-12-10', '+1.', '+2.']);
		expect(channel.getProfile(CAROL)?.displayName.value).toBe('Carol');
	});
});

describe('sending', () => {
	const send = async () => {
		await channel.sendMessage({ richtext: parseRt('hi') });
		await settle();
	};

	it('accepts the conversation if it was a request', async () => {
		// Only held weakly otherwise
		const convo = mergeConvo(ME, group('g', { status: 'request' }));
		const accepted = vi.fn();
		firehose.emitter.on('accepted', accepted);

		await open();
		await send();

		expect(accepted.mock.calls).toEqual([['g']]);
		expect(convo.id).toBe('g');
	});

	it("doesn't accept it if the message wasn't sent, or there's nothing to accept", async () => {
		let convo = mergeConvo(ME, group('g', { status: 'request' }));
		const accepted = vi.fn();
		firehose.emitter.on('accepted', accepted);

		await open();
		server.failing.add('chat.bsky.convo.sendMessage');
		await send();

		server.failing.clear();
		convo = mergeConvo(ME, direct('g'));
		await send();

		expect(accepted).not.toHaveBeenCalled();
		expect(convo.isRequest).toBe(false);
	});
});
