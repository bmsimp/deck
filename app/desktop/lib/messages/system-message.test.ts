import { expect, it } from 'vitest';

import type { ChatBskyConvoDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { ALICE, BOB, CAROL, ME } from './fake-chat-server';
import { getSystemMessageText } from './system-message';

type Data = ChatBskyConvoDefs.SystemMessageView['data'];

const NAMES: Record<Did, string> = { [ALICE]: 'Alice', [BOB]: 'Bob' };

const text = (data: Data) => getSystemMessageText(data, ME, (did) => NAMES[did]);

it('says who did what', () => {
	const add = (addedBy: Did, member: Did): Data => ({
		$type: 'chat.bsky.convo.defs#systemMessageDataAddMember',
		addedBy: { did: addedBy },
		member: { did: member },
		role: 'standard',
	});

	expect(text(add(ALICE, BOB))).toBe('Alice added Bob');
	expect(text(add(ALICE, ME))).toBe('Alice added you');
	expect(text(add(ME, BOB))).toBe('You added Bob');
	// Someone we know nothing about
	expect(text(add(ALICE, CAROL))).toBe('Alice added someone');
	expect(text(add(CAROL, BOB))).toBe('Someone added Bob');

	expect(
		text({
			$type: 'chat.bsky.convo.defs#systemMessageDataRemoveMember',
			removedBy: { did: ALICE },
			member: { did: BOB },
		}),
	).toBe('Alice removed Bob');

	expect(text({ $type: 'chat.bsky.convo.defs#systemMessageDataMemberLeave', member: { did: BOB } })).toBe(
		'Bob left',
	);
	expect(
		text({
			$type: 'chat.bsky.convo.defs#systemMessageDataMemberJoin',
			member: { did: BOB },
			role: 'standard',
		}),
	).toBe('Bob joined');

	expect(text({ $type: 'chat.bsky.convo.defs#systemMessageDataLockConvo', lockedBy: { did: ALICE } })).toBe(
		'Alice locked the group',
	);
	expect(
		text({
			$type: 'chat.bsky.convo.defs#systemMessageDataLockConvoPermanently',
			lockedBy: { did: ALICE },
		}),
	).toBe('Alice locked the group for good');
	expect(text({ $type: 'chat.bsky.convo.defs#systemMessageDataUnlockConvo', unlockedBy: { did: ME } })).toBe(
		'You unlocked the group',
	);
});

it('says what changed about the group', () => {
	expect(
		text({
			$type: 'chat.bsky.convo.defs#systemMessageDataEditGroup',
			oldName: 'Book club',
			newName: 'Film club',
		}),
	).toBe('The group is now called “Film club”');
	expect(text({ $type: 'chat.bsky.convo.defs#systemMessageDataEditGroup' })).toBe('The group was changed');
	expect(text({ $type: 'chat.bsky.convo.defs#systemMessageDataDisableJoinLink' })).toBe(
		'The invite link was turned off',
	);
});

it('still says something about kinds it has never heard of', () => {
	expect(text({ $type: 'chat.bsky.convo.defs#systemMessageDataParty' } as unknown as Data)).toBe(
		'The group was changed',
	);
});
