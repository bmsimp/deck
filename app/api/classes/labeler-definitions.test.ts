import { describe, expect, it } from 'vitest';

import type { Did } from '@atcute/lexicons';

import type { ModerationService } from '../moderation';
import { getModerationStatus } from '../moderation/status';
import { parsePreferences } from '../preferences';

import { LabelerDefinitions } from './labeler-definitions';

const BLUESKY = 'did:plc:ar7c4by46qjdydhdevvrndac';
const A = 'did:plc:labeleralabeleralabelera';
const B = 'did:plc:labelerblabelerblabelerb';

const create = (did: Did, name = 'first'): ModerationService => {
	return { did, profile: { handle: 'labeler.test', displayName: name }, prefs: {}, vals: [], defs: {} };
};

/** A server, a browser's storage, and any number of tabs on them. */
const setup = () => {
	const stored = new Map<string, string>();

	const env = {
		requests: [] as Did[][],
		labelers: new Map([BLUESKY, A, B].map((did) => [did, create(did as Did)])),
		failing: false,
		now: 1_000,
	};

	const createTab = () => {
		return new LabelerDefinitions({
			now: () => env.now,
			storage: {
				getItem: (key) => stored.get(key) ?? null,
				setItem: (key, value) => void stored.set(key, value),
			},
			fetch: async (dids) => {
				env.requests.push(dids);

				if (env.failing) {
					throw new Error('offline');
				}

				return dids.flatMap((did) => env.labelers.get(did) ?? []);
			},
		});
	};

	return { env, stored, createTab };
};

describe('LabelerDefinitions', () => {
	it('reads a labeler once, and remembers it', async () => {
		const { env, createTab } = setup();
		const tab = createTab();

		await Promise.all([tab.ensure([A]), tab.ensure([A])]);
		await tab.ensure([A]);

		expect(env.requests).toEqual([[A]]);
		expect(tab.get(A)).toEqual(create(A));
		expect(createTab().get(A)).toEqual(create(A));
	});

	it('splits up long lists', async () => {
		const { env, createTab } = setup();
		await createTab().ensure(Array.from({ length: 30 }, (_, i): Did => `did:plc:${i}`));

		expect(env.requests.map((dids) => dids.length)).toEqual([25, 5]);
	});

	it('only tries again after a failure when asked to', async () => {
		const { env, createTab } = setup();
		const tab = createTab();

		env.failing = true;
		await tab.ensure([A]);

		expect(tab.get(A)).toBe(undefined);
		expect(tab.hasFailed(A)).toBe(true);

		env.failing = false;
		await tab.ensure([A]);
		expect(env.requests).toHaveLength(1);

		await tab.retry([A, B]);
		expect(env.requests).toEqual([[A], [A]]);
		expect(tab.get(A)).toEqual(create(A));
		expect(tab.hasFailed(A)).toBe(false);
	});

	it('keeps the definitions of a labeler that is gone', async () => {
		const { env, createTab } = setup();
		const tab = createTab();
		await tab.ensure([A]);

		env.labelers.delete(A);
		await tab.refresh([A, B]);

		expect(tab.get(A)).toEqual({ ...create(A), deleted: true });
		expect(tab.get(B)).toEqual(create(B));
	});

	it('updates all of them at once, and stores only those', async () => {
		const { env, createTab } = setup();
		const tab = createTab();
		await tab.ensure([A, B]);

		env.now = 2_000;
		env.labelers.set(A, create(A, 'second'));
		await tab.refresh([A]);

		const next = createTab();
		expect(next.updatedAt).toBe(2_000);
		expect(next.get(A)?.profile.displayName).toBe('second');
		expect(next.get(B)).toBe(undefined);
	});

	it('does not forget a labeler that is added during an update', async () => {
		const { createTab } = setup();
		const tab = createTab();
		await tab.ensure([A]);

		await Promise.all([tab.refresh([A]), tab.ensure([B])]);
		expect(createTab().get(B)).toEqual(create(B));
	});

	it('stores a labeler again that was forgotten before', async () => {
		const { createTab } = setup();
		const tab = createTab();
		await tab.ensure([A, B]);
		await tab.refresh([A]);
		await tab.ensure([B]);

		expect(createTab().get(B)).toEqual(create(B));
	});

	it('reads a labeler again that failed before it was forgotten', async () => {
		const { env, createTab } = setup();
		const tab = createTab();

		env.failing = true;
		await tab.ensure([B]);

		env.failing = false;
		await tab.refresh([A]);
		await tab.ensure([B]);

		expect(tab.get(B)).toEqual(create(B));
	});

	it('keeps what it has if an update fails', async () => {
		const { env, createTab } = setup();
		const tab = createTab();
		await tab.ensure([A]);

		env.failing = true;
		await tab.refresh([A]);

		expect(tab.get(A)).toEqual(create(A));
		expect(tab.hasFailed(A)).toBe(false);
	});

	it('shares them with other tabs', async () => {
		const { createTab } = setup();
		const [one, two] = [createTab(), createTab()];

		await one.ensure([A]);
		two.handleStorageEvent({ key: 'labelers' });
		expect(two.get(A)).toEqual(create(A));

		// Doesn't know that the other tab has one that it never asked for itself
		const three = createTab();
		await two.ensure([B]);
		await three.ensure([BLUESKY]);
		expect(createTab().get(B)).toEqual(create(B));
	});

	it('starts over if storage is broken', () => {
		const { stored, createTab } = setup();
		stored.set('labelers', '{"$version":1,');

		expect(createTab().get(A)).toBe(undefined);
	});
});

describe('moderation status of an account', () => {
	const prefs = parsePreferences([{ $type: 'app.bsky.actor.defs#labelersPref', labelers: [{ did: A }] }]);

	it('waits for the preferences, and then for the labelers in them', async () => {
		const definitions = setup().createTab();
		await definitions.ensure([BLUESKY]);

		expect(getModerationStatus(undefined, undefined, definitions)).toBe('loading');
		expect(getModerationStatus(prefs, undefined, definitions)).toBe('loading');

		await definitions.ensure([A]);
		expect(getModerationStatus(prefs, undefined, definitions)).toBe('ready');
	});

	it('falls back to the defaults if the preferences can not be read', async () => {
		const definitions = setup().createTab();
		await definitions.ensure([BLUESKY]);

		expect(getModerationStatus(undefined, new Error('offline'), definitions)).toBe('defaults');
	});

	it('is still ready with older preferences if reading them again fails', async () => {
		const definitions = setup().createTab();
		await definitions.ensure([BLUESKY, A]);

		expect(getModerationStatus(prefs, new Error('offline'), definitions)).toBe('ready');
	});

	it('is incomplete if a labeler can not be read', async () => {
		const { env, createTab } = setup();
		const definitions = createTab();
		await definitions.ensure([BLUESKY]);

		env.failing = true;
		await definitions.ensure([A]);

		expect(getModerationStatus(prefs, undefined, definitions)).toBe('incomplete');
	});
});
