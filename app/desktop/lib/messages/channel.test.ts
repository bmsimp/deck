import { createRoot } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseRt } from '~/api/richtext/composer';
import { convos, mergeConvo } from '~/api/stores/convo';
import { profiles } from '~/api/stores/profiles';

import {
	type Channel,
	type ChannelMessage,
	type Entry,
	EntryType,
	type MessageEntry,
	createChannel,
} from './channel';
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
	reaction,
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

/** Holds the answers to a method until it's released */
const hold = (nsid: string) => {
	const releases: (() => void)[] = [];

	server.before = (request) => {
		return request.nsid === nsid ? new Promise((resolve) => releases.push(resolve)) : undefined;
	};

	return () => releases.forEach((release) => release());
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

describe('catching up', () => {
	it("doesn't add messages from before the ones that were loaded", async () => {
		server.messages = [message('3', ALICE), message('4', ALICE)];
		await open();

		await receive(
			...['2', '4', '5'].map(
				(id): ConvoEvent => ({
					$type: 'chat.bsky.convo.defs#logCreateMessage',
					convoId: 'g',
					rev: id,
					message: message(id, ALICE),
				}),
			),
		);

		expect(outline()).toEqual(['date 2026-12-10', '+3', '4', '5.']);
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

const getMessage = (id: string) => {
	const entry = entries().find((entry) => entry.type === EntryType.MESSAGE && entry.message.id === id);
	return (entry as MessageEntry).message;
};

/** Who reacted to a message, and with what */
const reactionsOf = (id: string) => {
	return channel.getReactions(getMessage(id)).map((r) => `${r.value} ${r.sender.did}`);
};

describe('reactions', () => {
	const reacted = (
		type: 'logAddReaction' | 'logRemoveReaction',
		rev: string,
		extra: Parameters<typeof message>[2],
	): ConvoEvent => ({
		$type: `chat.bsky.convo.defs#${type}`,
		convoId: 'g',
		rev,
		message: message('1', ALICE, extra),
		reaction: reaction('👍', BOB),
		relatedProfiles: [member(ALICE), member(BOB)],
	});

	it('shows the ones that were already there', async () => {
		server.messages = [message('1', ALICE, { reactions: [reaction('👍', BOB)] }), message('2', ALICE)];
		await open();

		expect(reactionsOf('1')).toEqual([`👍 ${BOB}`]);
		expect(reactionsOf('2')).toEqual([]);
	});

	it('follows others adding and removing them', async () => {
		server.messages = [message('1', ALICE), message('2', ALICE)];
		await open();

		await receive(reacted('logAddReaction', '3', { reactions: [reaction('👍', BOB)] }));
		expect(reactionsOf('1')).toEqual([`👍 ${BOB}`]);
		expect(reactionsOf('2')).toEqual([]);
		expect(channel.getProfile(BOB)?.displayName.value).toBe('Bob');

		await receive(reacted('logRemoveReaction', '4', { reactions: [] }));
		expect(reactionsOf('1')).toEqual([]);
	});

	describe('that come in while the messages are loading', () => {
		const created = (id: string): ConvoEvent => ({
			$type: 'chat.bsky.convo.defs#logCreateMessage',
			convoId: 'g',
			rev: id,
			message: message(id, ALICE),
		});

		const openDuring = async (...events: ConvoEvent[]) => {
			const release = hold('chat.bsky.convo.getMessages');

			await open();
			await receive(...events);

			release();
			await settle();
		};

		it('are shown, without losing the message', async () => {
			// Reacting might count as a new revision of the message
			server.messages = [message('1', ALICE, { rev: '3' }), message('5', ALICE)];

			await openDuring(
				reacted('logAddReaction', '3', {}),
				created('5'),
				reacted('logAddReaction', '6', { reactions: [reaction('👍', BOB)] }),
				created('7'),
			);

			expect(outline()).toEqual(['date 2026-12-10', '+1', '5', '7.']);
			expect(reactionsOf('1')).toEqual([`👍 ${BOB}`]);
		});

		it("don't bring back anything older than the messages", async () => {
			const saved = { reactions: [reaction('👍', BOB)] };
			server.messages = [
				message('4', ALICE),
				message('1', ALICE, { ...saved, rev: '5' }),
				message('6', ALICE),
			];

			await openDuring(created('2'), reacted('logRemoveReaction', '3', {}), created('4'));

			expect(outline()).not.toContain('2');
			expect(outline()).toEqual(['date 2026-12-10', '+4', '1', '6.']);
			expect(reactionsOf('1')).toEqual([`👍 ${BOB}`]);
		});
	});
});

describe('reacting', () => {
	it('adds a reaction right away, and removes it if you pick it again', async () => {
		server.messages = [message('1', ALICE, { reactions: [reaction('👍', BOB)] })];
		await open();

		const release = hold('chat.bsky.convo.addReaction');
		channel.toggleReaction(getMessage('1'), '👍');
		await settle();

		expect(reactionsOf('1')).toEqual([`👍 ${BOB}`, `👍 ${ME}`]);

		release();
		await settle();

		expect(reactionsOf('1')).toEqual([`👍 ${BOB}`, `👍 ${ME}`]);

		await channel.toggleReaction(getMessage('1'), '👍');

		expect(reactionsOf('1')).toEqual([`👍 ${BOB}`]);

		const input = { convoId: 'g', messageId: '1', value: '👍' };
		expect(server.calls('chat.bsky.convo.addReaction').map((r) => r.input)).toEqual([input]);
		expect(server.calls('chat.bsky.convo.removeReaction').map((r) => r.input)).toEqual([input]);
	});

	it('puts things back and says why if it fails', async () => {
		server.messages = [message('1', ALICE, { reactions: [reaction('❤️', ME)] })];
		await open();

		server.failing.add('chat.bsky.convo.addReaction').add('chat.bsky.convo.removeReaction');

		await channel.toggleReaction(getMessage('1'), '❤️');

		expect(reactionsOf('1')).toEqual([`❤️ ${ME}`]);
		expect(channel.getReactionError(getMessage('1'))).toBe(`Couldn't change your reaction, try again.`);

		server.error = 'ReactionLimitReached';
		await channel.toggleReaction(getMessage('1'), '👍');

		expect(reactionsOf('1')).toEqual([`❤️ ${ME}`]);
		expect(channel.getReactionError(getMessage('1'))).toBe(`You can't add more reactions to this message.`);

		server.failing.clear();
		await channel.toggleReaction(getMessage('1'), '👍');

		expect(channel.getReactionError(getMessage('1'))).toBeUndefined();
	});

	it("catches up right away if it was checking for news when it's saved", async () => {
		server.messages = [message('1', ALICE)];
		await open();

		const release = hold('chat.bsky.convo.getLog');
		firehose.poll();
		await settle();

		const polls = server.calls('chat.bsky.convo.getLog').length;
		await channel.toggleReaction(getMessage('1'), '👍');
		release();
		server.before = undefined;
		await settle();

		expect(server.calls('chat.bsky.convo.getLog')).toHaveLength(polls + 1);
	});

	it("keeps yours when someone else reacts before it's saved", async () => {
		server.messages = [message('1', ALICE)];
		await open();

		const release = hold('chat.bsky.convo.addReaction');
		channel.toggleReaction(getMessage('1'), '👍');
		channel.toggleReaction(getMessage('1'), '😂');
		// It's still being added, so this does nothing
		channel.toggleReaction(getMessage('1'), '👍');

		await receive({
			$type: 'chat.bsky.convo.defs#logAddReaction',
			convoId: 'g',
			rev: '2',
			message: message('1', ALICE, { reactions: [reaction('👀', BOB)] }),
			reaction: reaction('👀', BOB),
		});

		const expected = [`👀 ${BOB}`, `👍 ${ME}`, `😂 ${ME}`];
		expect(reactionsOf('1')).toEqual(expected);

		release();
		await settle();

		expect(reactionsOf('1')).toEqual(expected);
		expect(server.calls('chat.bsky.convo.addReaction')).toHaveLength(2);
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

describe('replying', () => {
	const reply = async (id: string) => {
		const sent = channel.sendMessage({ richtext: parseRt('hi'), replyTo: getMessage(id) });
		await settle();
		return sent;
	};

	const last = () => (entries().at(-1) as MessageEntry).message as ChannelMessage;

	it('says which message it replies to, and shows it while sending', async () => {
		server.messages = [message('1', ALICE), message('2', ALICE)];
		await open();

		const release = hold('chat.bsky.convo.sendMessage');

		reply('1');
		await settle();

		expect(last()).toMatchObject({ rev: '', text: 'hi', replyTo: { id: '1', text: 'message 1' } });

		release();
		await settle();

		expect(server.calls('chat.bsky.convo.sendMessage').map((r) => r.input)).toEqual([
			{ convoId: 'g', message: { text: 'hi', facets: [], replyTo: { messageId: '1' } } },
		]);
	});

	it('still replies to it when you retry', async () => {
		server.messages = [message('1', ALICE)];
		await open();

		server.failing.add('chat.bsky.convo.sendMessage');
		await reply('1');

		expect(last().$failure!.isReplyTargetGone).toBe(false);

		last().$failure!.retry();
		await settle();

		const inputs = server.calls('chat.bsky.convo.sendMessage').map((r) => r.input.message.replyTo);
		expect(inputs).toEqual([{ messageId: '1' }, { messageId: '1' }]);
	});

	it('retries without the reply if that message is gone', async () => {
		server.messages = [message('1', ALICE)];
		await open();

		server.failing.add('chat.bsky.convo.sendMessage');
		server.error = 'ReplyTargetNotFound';
		await reply('1');

		expect(last().$failure!.isReplyTargetGone).toBe(true);

		last().$failure!.retry();
		await settle();

		const inputs = server.calls('chat.bsky.convo.sendMessage').map((r) => r.input.message.replyTo);
		expect(inputs).toEqual([{ messageId: '1' }, undefined]);
	});

	it('knows which messages were deleted, so replies can stop showing them', async () => {
		server.messages = [message('1', ALICE), message('2', BOB, { replyTo: message('1', ALICE) })];
		await open();

		expect(channel.isDeleted('1')).toBe(false);

		await receive({
			$type: 'chat.bsky.convo.defs#logDeleteMessage',
			convoId: 'g',
			rev: '3',
			message: { ...message('1', ALICE), $type: 'chat.bsky.convo.defs#deletedMessageView' },
		});

		expect(outline()).toEqual(['date 2026-12-10', '+2.']);
		expect(channel.isDeleted('1')).toBe(true);
		expect(channel.isDeleted('2')).toBe(false);
	});
});
