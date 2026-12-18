import { describe, expect, it } from 'vitest';

import { formatKnownFollowers } from './known-followers';

const person = (handle: string, displayName?: string) => ({
	did: `did:plc:${handle.split('.')[0]}` as const,
	handle: handle as `${string}.${string}`,
	displayName,
});

describe('formatKnownFollowers', () => {
	it('names one follower by display name', () => {
		expect(formatKnownFollowers({ count: 1, followers: [person('alice.test', 'Alice')] })).toBe(
			'Followed by Alice',
		);
	});

	it('falls back to the handle when there is no display name', () => {
		expect(
			formatKnownFollowers({
				count: 2,
				followers: [person('alice.test', 'Alice'), person('bob.test')],
			}),
		).toBe('Followed by Alice and bob.test');
	});

	it('names two and counts the rest', () => {
		expect(
			formatKnownFollowers({
				count: 7,
				followers: [person('alice.test', 'Alice'), person('bob.test', 'Bob'), person('carol.test', 'Carol')],
			}),
		).toBe('Followed by Alice, Bob, and 5 others you follow');
	});

	it('says "other" for a single remaining follower', () => {
		expect(
			formatKnownFollowers({
				count: 3,
				followers: [person('alice.test', 'Alice'), person('bob.test', 'Bob'), person('carol.test', 'Carol')],
			}),
		).toBe('Followed by Alice, Bob, and 1 other you follow');
	});

	it('is empty when nobody you follow follows them', () => {
		expect(formatKnownFollowers({ count: 0, followers: [] })).toBe('');
	});
});
