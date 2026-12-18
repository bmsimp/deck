import { describe, expect, it, vi } from 'vitest';

import type { Did } from '@atcute/lexicons';

import type { MultiagentAccountData } from '~/api/classes/multiagent';

import { createAccountProfileRefresher } from './account-profiles';

const ALICE = 'did:plc:alice' as Did;
const BOB = 'did:plc:bob' as Did;

const oauth = (did: Did, reauth = false): MultiagentAccountData => ({
	kind: 'oauth',
	did,
	handle: 'alice.test',
	chat: false,
	reauth,
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createAccountProfileRefresher', () => {
	it('fetches the own profile of every account', () => {
		const fetch = vi.fn(() => Promise.resolve());
		const refresh = createAccountProfileRefresher(fetch);

		refresh([oauth(ALICE), oauth(BOB)]);

		expect(fetch.mock.calls).toEqual([[ALICE], [BOB]]);
	});

	it('fetches each account once, and newly added accounts when they appear', () => {
		const fetch = vi.fn(() => Promise.resolve());
		const refresh = createAccountProfileRefresher(fetch);

		refresh([oauth(ALICE)]);
		refresh([oauth(ALICE), oauth(BOB)]);

		expect(fetch.mock.calls).toEqual([[ALICE], [BOB]]);
	});

	it('skips accounts that have to sign in again', () => {
		const fetch = vi.fn(() => Promise.resolve());
		const refresh = createAccountProfileRefresher(fetch);

		refresh([oauth(ALICE, true)]);
		expect(fetch).not.toHaveBeenCalled();

		refresh([oauth(ALICE, false)]);
		expect(fetch.mock.calls).toEqual([[ALICE]]);
	});

	it('tries again after a failed fetch', async () => {
		const fetch = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
		const refresh = createAccountProfileRefresher(fetch);

		refresh([oauth(ALICE)]);
		await flush();
		refresh([oauth(ALICE)]);

		expect(fetch.mock.calls).toEqual([[ALICE], [ALICE]]);
	});
});
