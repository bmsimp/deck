import { describe, expect, it } from 'vitest';

import type { Did } from '@atcute/lexicons';

import {
	type MutedWord,
	type PreferencesEdit,
	type RawPreference,
	addLabeler,
	addMutedWord,
	removeMutedWord,
	setAdultContentEnabled,
	setLabelVisibility,
	updateMutedWord,
} from '../preferences';

import { AccountPreferencesStore, type ExclusiveRunner, createLocalRunner } from './account-preferences';

const ALICE = 'did:plc:alicealicealicealicealic';
const BOB = 'did:plc:bobbobbobbobbobbobbobbob';
const LABELER = 'did:plc:labelerlabelerlabelerla';

const KEY = `account-prefs:${ALICE}`;
const MINUTE = 60_000;

const ADULT_ON: RawPreference = { $type: 'app.bsky.actor.defs#adultContentPref', enabled: true };
const BIRTH_DATE: RawPreference = { $type: 'app.bsky.actor.defs#personalDetailsPref', birthDate: '1990' };
const UNKNOWN: RawPreference = { $type: 'app.bsky.actor.defs#futurePref', nested: { a: [1, null] } };

class FakeStorage {
	map = new Map<string, string>();

	get length() {
		return this.map.size;
	}
	key(index: number) {
		return [...this.map.keys()][index] ?? null;
	}
	getItem(key: string) {
		return this.map.get(key) ?? null;
	}
	setItem(key: string, value: string) {
		this.map.set(key, value);
	}
	removeItem(key: string) {
		this.map.delete(key);
	}
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve));

/** A server, a browser's storage and locks, and any number of tabs on them. */
const setup = (initial: RawPreference[] = []) => {
	const env = {
		lists: { [ALICE]: initial, [BOB]: [] } as Record<Did, unknown>,
		reads: 0,
		writes: [] as RawPreference[][],
		failRead: false,
		failWrite: false as false | 'before' | 'after',
		signedIn: [ALICE, BOB] as Did[],
		now: 1_000 * MINUTE,
		storage: new FakeStorage(),
	};

	const locks = createLocalRunner();

	const createTab = (runExclusive: ExclusiveRunner = locks) => {
		return new AccountPreferencesStore({
			storage: env.storage,
			now: () => env.now,
			isSignedIn: (did) => env.signedIn.includes(did),
			runExclusive: runExclusive,
			connect: async (did) => ({
				async read() {
					env.reads++;
					const list = structuredClone(env.lists[did]);
					await tick();

					if (env.failRead) {
						throw new Error('read failed');
					}

					return list as RawPreference[];
				},
				async write(prefs) {
					await tick();

					if (env.failWrite === 'before') {
						throw new Error('write failed');
					}

					env.writes.push(structuredClone(prefs));
					env.lists[did] = structuredClone(prefs);

					if (env.failWrite === 'after') {
						throw new Error('write timed out');
					}
				},
			}),
		});
	};

	return { env, createTab, tab: createTab() };
};

describe('reading', () => {
	it('has nothing until the first read, then keeps a copy for the next start', async () => {
		const { env, createTab, tab } = setup([ADULT_ON]);
		expect(tab.get(ALICE)).toBeUndefined();

		await tab.refresh(ALICE);
		expect(tab.get(ALICE)?.adultContentEnabled).toBe(true);

		env.failRead = true;
		expect(createTab().get(ALICE)?.adultContentEnabled).toBe(true);
	});

	it('can make sure that a copy from storage is not all there is', async () => {
		const { env, createTab, tab } = setup([ADULT_ON]);
		await tab.refresh(ALICE);
		env.lists[ALICE] = [];

		const other = createTab();
		expect(other.get(ALICE)?.adultContentEnabled).toBe(true);

		await other.ensureRead(ALICE);
		expect(other.get(ALICE)?.adultContentEnabled).toBe(false);

		// Once is enough
		const reads = env.reads;
		await other.ensureRead(ALICE);
		expect(env.reads).toBe(reads);
	});

	it('reports when it could not make sure', async () => {
		const { env, tab } = setup([ADULT_ON]);
		env.failRead = true;

		await expect(tab.ensureRead(ALICE)).rejects.toThrow('read failed');
	});

	it('keeps only the members it uses in browser storage', async () => {
		const { env, tab } = setup([ADULT_ON, BIRTH_DATE, UNKNOWN]);
		await tab.refresh(ALICE);

		expect(JSON.parse(env.storage.getItem(KEY)!).preferences).toEqual([ADULT_ON]);
	});

	it('keeps the last copy and reports the error when a read fails, until one succeeds', async () => {
		const { env, tab } = setup([ADULT_ON]);
		await tab.refresh(ALICE);

		env.failRead = true;
		await expect(tab.refresh(ALICE)).rejects.toThrow('read failed');
		expect(tab.get(ALICE)?.adultContentEnabled).toBe(true);
		expect(tab.getError(ALICE)).toBeInstanceOf(Error);

		env.failRead = false;
		await tab.refresh(ALICE);
		expect(tab.getError(ALICE)).toBeUndefined();
	});

	it('shares one request between simultaneous reads', async () => {
		const { env, tab } = setup();
		await Promise.all([tab.refresh(ALICE), tab.refresh(ALICE)]);

		expect(env.reads).toBe(1);
	});

	it('ignores a damaged copy', () => {
		const { env, tab } = setup();
		env.storage.setItem(KEY, '{"$version":1,"readAt":1,"preferences":[null]}');

		expect(tab.get(ALICE)).toBeUndefined();
	});

	it('reads each account once on start, and again after 5 minutes', async () => {
		const { env, tab } = setup();

		tab.syncAccounts([ALICE, BOB]);
		await tab.refresh(ALICE);
		await tab.refresh(BOB);
		tab.syncAccounts([ALICE, BOB]);
		expect(env.reads).toBe(2);

		env.now += 5 * MINUTE;
		tab.refreshStale([ALICE, BOB]);
		expect(env.reads).toBe(2);

		env.now += 1;
		tab.refreshStale([ALICE, BOB]);
		await tab.refresh(ALICE);
		await tab.refresh(BOB);
		expect(env.reads).toBe(4);
	});
});

describe('editing', () => {
	it('shows the edit right away and sends back members it does not use', async () => {
		const { env, tab } = setup([BIRTH_DATE, UNKNOWN]);
		await tab.refresh(ALICE);

		const promise = tab.update(ALICE, setAdultContentEnabled(true));
		expect(tab.get(ALICE)?.adultContentEnabled).toBe(true);
		expect(env.writes).toEqual([]);

		await promise;
		expect(env.lists[ALICE]).toEqual([BIRTH_DATE, UNKNOWN, ADULT_ON]);
	});

	it('builds on what another app saved in the meantime', async () => {
		const { env, tab } = setup();
		await tab.refresh(ALICE);

		env.lists[ALICE] = [UNKNOWN, ADULT_ON];
		await tab.update(ALICE, addLabeler(LABELER));

		expect(env.lists[ALICE]).toEqual([
			UNKNOWN,
			ADULT_ON,
			{ $type: 'app.bsky.actor.defs#labelersPref', labelers: [{ did: LABELER }] },
		]);
		expect(tab.get(ALICE)?.adultContentEnabled).toBe(true);
	});

	it('keeps both of two simultaneous edits, in one tab or in two', async () => {
		const { env, createTab, tab } = setup();
		const other = createTab();

		await Promise.all([
			tab.update(ALICE, setAdultContentEnabled(true)),
			tab.update(ALICE, addLabeler(LABELER)),
			other.update(ALICE, setLabelVisibility('nudity', 'hide')),
		]);

		await tab.refresh(ALICE);
		expect(env.writes).toHaveLength(3);
		expect(tab.get(ALICE)).toMatchObject({
			adultContentEnabled: true,
			labelers: [LABELER],
			labels: { nudity: 'hide' },
		});
	});

	// Guards the test above: without the lock, it has to lose an edit.
	it('loses an edit without the lock', async () => {
		const { env, createTab } = setup();
		const tab = createTab((_name, fn) => fn());

		await Promise.all([
			tab.update(ALICE, setAdultContentEnabled(true)),
			tab.update(ALICE, addLabeler(LABELER)),
		]);

		expect(env.lists[ALICE]).toHaveLength(1);
	});

	it('is not undone by a read that started earlier', async () => {
		const { tab } = setup();

		await Promise.all([tab.refresh(ALICE), tab.update(ALICE, setAdultContentEnabled(true))]);
		expect(tab.get(ALICE)?.adultContentEnabled).toBe(true);
	});

	it('writes nothing when the server already has the change', async () => {
		const { env, tab } = setup([ADULT_ON]);
		await tab.update(ALICE, setAdultContentEnabled(true));

		expect(env.writes).toEqual([]);
		expect(tab.get(ALICE)?.adultContentEnabled).toBe(true);
	});

	it('undoes the edit and writes nothing when reading fails', async () => {
		const { env, tab } = setup([UNKNOWN]);
		await tab.refresh(ALICE);

		env.failRead = true;
		await expect(tab.update(ALICE, setAdultContentEnabled(true))).rejects.toThrow('read failed');

		expect(tab.get(ALICE)?.adultContentEnabled).toBe(false);
		expect(env.writes).toEqual([]);
	});

	it.each([
		['nothing', undefined],
		['an error body', { error: 'Oops' }],
		['a member without a type', [ADULT_ON, { enabled: true }]],
	])('refuses to write over a list when the server returns %s', async (_name, response) => {
		const { env, tab } = setup();
		env.lists[ALICE] = response;

		await expect(tab.update(ALICE, addLabeler(LABELER))).rejects.toThrow('invalid preferences');
		expect(env.writes).toEqual([]);
	});

	it('undoes only the edit that failed to save', async () => {
		const { env, tab } = setup();
		await tab.refresh(ALICE);

		env.failWrite = 'before';
		const failed = tab.update(ALICE, setAdultContentEnabled(true)).catch((err) => {
			env.failWrite = false;
			return err;
		});
		const saved = tab.update(ALICE, addLabeler(LABELER));

		expect(await failed).toBeInstanceOf(Error);
		expect(tab.get(ALICE)).toMatchObject({ adultContentEnabled: false, labelers: [LABELER] });

		await saved;
		expect(tab.get(ALICE)).toMatchObject({ adultContentEnabled: false, labelers: [LABELER] });
		expect(env.writes).toHaveLength(1);
	});

	it('reads again soon after a failed save, which may have gone through', async () => {
		const { env, tab } = setup();
		await tab.refresh(ALICE);

		env.failWrite = 'after';
		await expect(tab.update(ALICE, setAdultContentEnabled(true))).rejects.toThrow('timed out');
		expect(tab.get(ALICE)?.adultContentEnabled).toBe(false);

		tab.refreshStale([ALICE]);
		await tab.refresh(ALICE);
		expect(tab.get(ALICE)?.adultContentEnabled).toBe(true);
	});

	it('does not count as failed when browser storage is full', async () => {
		const { env, tab } = setup();
		env.storage.setItem = () => {
			throw new Error('QuotaExceededError');
		};

		await tab.update(ALICE, setAdultContentEnabled(true));
		expect(tab.get(ALICE)?.adultContentEnabled).toBe(true);
	});
});

describe('editing muted words', () => {
	it('sends back every other preference, and what it does not know about a word, unchanged', async () => {
		const others: RawPreference[] = [
			ADULT_ON,
			BIRTH_DATE,
			UNKNOWN,
			{ $type: 'app.bsky.actor.defs#savedFeedsPrefV2', items: [{ id: 'a', pinned: true }] },
			{ $type: 'app.bsky.actor.defs#contentLabelPref', label: 'porn', visibility: 'hide', future: 1 },
		];

		const known = {
			id: '1',
			value: 'one',
			targets: ['tag', 'future'],
			actorTarget: 'all',
			future: { a: [1] },
		};
		const legacy = { value: 'legacy', targets: ['content'], future: 2 };
		const pref = { $type: 'app.bsky.actor.defs#mutedWordsPref', future: 3 };

		const { env, tab } = setup([...others, { ...pref, items: [known, legacy] }]);
		await tab.refresh(ALICE);

		// What the rest of the app works with, rather than the objects from above
		const word = (value: string) => tab.get(ALICE)!.mutedWords.find((word) => word.value === value)!;

		await tab.update(ALICE, updateMutedWord(word('one'), { value: 'renamed' }));
		expect(env.lists[ALICE]).toEqual([
			...others,
			{ ...pref, items: [{ ...known, value: 'renamed' }, legacy] },
		]);

		await tab.update(ALICE, addMutedWord({ value: 'new', tagsOnly: false, excludeFollowing: false }));
		expect(env.lists[ALICE]).toEqual([
			...others,
			{ ...pref, items: [{ ...known, value: 'renamed' }, legacy, word('new')] },
		]);

		await tab.update(ALICE, removeMutedWord(word('new')));
		await tab.update(ALICE, removeMutedWord(word('renamed')));
		expect(env.lists[ALICE]).toEqual([...others, { ...pref, items: [legacy] }]);

		expect(env.writes).toHaveLength(4);
		expect(env.lists[BOB]).toEqual([]);
	});

	it('does not save a word twice when trying again after a save that went through', async () => {
		const $type = 'app.bsky.actor.defs#mutedWordsPref';
		const legacy = { value: 'legacy', targets: ['tag', 'content'] };

		const { env, tab } = setup([{ $type, items: [legacy] }]);
		await tab.refresh(ALICE);

		const attempt = async (edit: PreferencesEdit, failWrite: typeof env.failWrite) => {
			env.failWrite = failWrite;
			await tab.update(ALICE, edit).catch(() => {});
		};

		const fields = { value: 'new', tagsOnly: false, excludeFollowing: false };
		await attempt(addMutedWord(fields, 'id-1'), 'after');
		await attempt(addMutedWord({ ...fields, tagsOnly: true }, 'id-1'), false);

		await attempt(updateMutedWord(legacy as MutedWord, { value: 'renamed' }, 'id-2'), 'after');
		await attempt(updateMutedWord(legacy as MutedWord, { value: 'again' }, 'id-2'), false);

		expect(env.lists[ALICE]).toEqual([
			{
				$type,
				items: [
					{ ...legacy, id: 'id-2', value: 'again' },
					{ id: 'id-1', value: 'new', targets: ['tag'], actorTarget: 'all' },
				],
			},
		]);
	});

	it('keeps a word that another app added in the meantime', async () => {
		const items = [{ id: '1', value: 'one', targets: ['tag'] }];
		const added = { id: '2', value: 'two', targets: ['tag'] };
		const $type = 'app.bsky.actor.defs#mutedWordsPref';

		const { env, tab } = setup([{ $type, items }]);
		await tab.refresh(ALICE);

		env.lists[ALICE] = [{ $type, items: [added, ...items] }];
		await tab.update(ALICE, removeMutedWord(tab.get(ALICE)!.mutedWords[0]));

		expect(env.lists[ALICE]).toEqual([{ $type, items: [added] }]);
		expect(tab.get(ALICE)!.mutedWords).toEqual([added]);
	});
});

describe('other tabs', () => {
	it('takes over their changes, even if an event arrives late', async () => {
		const { createTab, tab } = setup();
		const other = createTab();
		await tab.refresh(ALICE);
		await other.update(ALICE, setAdultContentEnabled(true));

		tab.handleStorageEvent({ key: KEY });
		expect(tab.get(ALICE)?.adultContentEnabled).toBe(true);

		// The event for this edit's predecessor shows up after it's saved.
		await tab.update(ALICE, addLabeler(LABELER));
		tab.handleStorageEvent({ key: KEY });
		expect(tab.get(ALICE)?.labelers).toEqual([LABELER]);
	});
});

describe('removing an account', () => {
	it('deletes its copy, changes nothing on the server and leaves other accounts alone', async () => {
		const { env, tab } = setup([ADULT_ON]);
		env.storage.setItem('rantai_prefs', '{}');
		await tab.refresh(ALICE);
		await tab.refresh(BOB);

		env.signedIn = [BOB];
		tab.syncAccounts([BOB]);

		expect(tab.get(ALICE)).toBeUndefined();
		expect([...env.storage.map.keys()].sort()).toEqual([`account-prefs:${BOB}`, 'rantai_prefs']);
		expect(env.writes).toEqual([]);
	});

	it('deletes a copy left behind by an earlier session', async () => {
		const { env, createTab, tab } = setup([ADULT_ON]);
		await tab.refresh(ALICE);

		createTab().syncAccounts([]);
		expect(env.storage.getItem(KEY)).toBeNull();
	});

	it('stays deleted when a read finishes afterwards, and drops edits that were waiting', async () => {
		const { env, tab } = setup([ADULT_ON]);
		const pending = [
			tab.refresh(ALICE),
			tab.update(ALICE, addLabeler(LABELER)),
			tab.update(ALICE, setAdultContentEnabled(false)),
		];
		await Promise.resolve();

		env.signedIn = [BOB];
		tab.syncAccounts([BOB]);
		const results = await Promise.allSettled(pending);

		expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected', 'rejected']);
		expect(env.writes).toEqual([]);
		expect(env.storage.getItem(KEY)).toBeNull();
		expect(tab.get(ALICE)).toBeUndefined();
	});

	it('reads again after signing back in', async () => {
		const { env, tab } = setup([ADULT_ON]);
		await tab.refresh(ALICE);
		tab.syncAccounts([]);

		tab.syncAccounts([ALICE]);
		await tab.refresh(ALICE);
		expect(env.reads).toBe(2);
		expect(tab.get(ALICE)?.adultContentEnabled).toBe(true);
	});
});

describe('createLocalRunner', () => {
	it('carries on after a failure and does not mix names', async () => {
		const run = createLocalRunner();
		const order: string[] = [];

		const failed = run('a', async () => {
			await tick();
			order.push('a1');
			throw new Error('nope');
		});
		const second = run('a', async () => void order.push('a2'));
		const other = run('b', async () => void order.push('b1'));

		await expect(failed).rejects.toThrow('nope');
		await Promise.all([second, other]);
		expect(order).toEqual(['b1', 'a1', 'a2']);
	});
});
