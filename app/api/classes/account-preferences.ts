import { batch } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import { EQUALS_DEQUAL } from '~/utils/dequal';
import { signal } from '~/utils/signals';

import {
	type AccountPreferences,
	type PreferencesEdit,
	type RawPreference,
	isUsedPreference,
	parsePreferences,
} from '../preferences';

/** One connection to an account's server. */
export interface PreferencesRemote {
	read(): Promise<RawPreference[]>;
	/** Replaces the whole list. */
	write(prefs: RawPreference[]): Promise<void>;
}

/** Runs `fn` once every earlier call with the same name has finished. */
export type ExclusiveRunner = <T>(name: string, fn: () => Promise<T>) => Promise<T>;

export interface AccountPreferencesOptions {
	connect: (did: Did) => Promise<PreferencesRemote>;
	isSignedIn: (did: Did) => boolean;
	/** Has to hold across browser tabs, or simultaneous edits can overwrite each other. */
	runExclusive: ExclusiveRunner;
	storage: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;
	now?: () => number;
}

interface Cached {
	$version: 1;
	/** When it was last read from the server. */
	readAt: number;
	/** Only the members we use, see {@link isUsedPreference}. */
	preferences: RawPreference[];
}

const STORAGE_PREFIX = 'account-prefs:';

/** How old the last read can be before returning to the tab reads again. */
const STALE_TIME = 5 * 60 * 1_000;

class Entry {
	/** Last list known to be on the server. */
	cached: Cached | undefined;
	/** Edits shown to the user that aren't saved yet. */
	pending: PreferencesEdit[] = [];
	/** Changes when the account is removed, to drop whatever was in flight for it. */
	generation = 0;
	refreshing: Promise<void> | undefined;
	/** Whether this tab has tried to read it yet. */
	attempted = false;
	/** Whether `cached` comes from this tab reading it, rather than from storage. */
	read = false;

	// Most reads find nothing new, don't make everything on screen update for those.
	readonly view = signal<AccountPreferences | undefined>(undefined, EQUALS_DEQUAL);
	readonly error = signal<unknown>(undefined);

	constructor(cached: Cached | undefined) {
		this.cached = cached;
		this.updateView();
	}

	/** Replaces the last known list, which also settles any earlier error. */
	setCached(cached: Cached | undefined) {
		this.cached = cached;

		batch(() => {
			this.error.value = undefined;
			this.updateView();
		});
	}

	/** Starts over, dropping whatever is in flight. */
	reset() {
		this.generation++;
		this.pending = [];
		this.refreshing = undefined;
		this.attempted = false;
		this.read = false;
		this.setCached(undefined);
	}

	updateView() {
		const cached = this.cached;

		this.view.value =
			cached && parsePreferences(this.pending.reduce((prefs, edit) => edit(prefs), cached.preferences));
	}
}

/**
 * Account preferences for every signed-in account.
 *
 * The server has no conflict detection, so every edit reads the list again,
 * changes one thing, and writes all of it back, one at a time per account.
 */
export class AccountPreferencesStore {
	#options: AccountPreferencesOptions;
	#now: () => number;

	#entries = new Map<Did, Entry>();

	constructor(options: AccountPreferencesOptions) {
		this.#options = options;
		this.#now = options.now ?? Date.now;
	}

	/**
	 * The account's preferences, with unsaved edits applied. `undefined` if they
	 * were never loaded. Reactive.
	 */
	get(did: Did): AccountPreferences | undefined {
		return this.#entry(did).view.value;
	}

	/** Why the last read failed, `undefined` if it didn't. Reactive. */
	getError(did: Did): unknown {
		return this.#entry(did).error.value;
	}

	/** Reads the preferences from the server. */
	refresh(did: Did): Promise<void> {
		const entry = this.#entry(did);
		if (entry.refreshing) {
			return entry.refreshing;
		}

		const generation = entry.generation;
		entry.attempted = true;

		const promise = this.#withRemote(did, async (remote) => {
			this.#commit(did, entry, generation, await readList(remote));
		})
			.catch((err) => {
				if (entry.generation === generation) {
					entry.error.value = err;
				}

				throw err;
			})
			.finally(() => {
				if (entry.refreshing === promise) {
					entry.refreshing = undefined;
				}
			});

		return (entry.refreshing = promise);
	}

	/**
	 * Resolves once this tab has read the preferences, for when a copy from storage
	 * won't do. Older versions leave out members that they didn't use yet.
	 */
	async ensureRead(did: Did): Promise<void> {
		if (!this.#entry(did).read) {
			await this.refresh(did);
		}
	}

	/**
	 * Applies an edit locally and saves it. If saving fails, the edit is undone
	 * and the returned promise rejects; it isn't retried.
	 */
	async update(did: Did, edit: PreferencesEdit): Promise<void> {
		const entry = this.#entry(did);
		const generation = entry.generation;

		const settle = () => {
			const index = entry.pending.indexOf(edit);
			if (entry.generation === generation && index !== -1) {
				entry.pending.splice(index, 1);
			}
		};

		try {
			entry.pending.push(edit);
			entry.updateView();

			await this.#withRemote(did, async (remote) => {
				const current = await readList(remote);

				// Removing an account changes nothing on the server, so don't save
				// edits that were still waiting for their turn.
				if (!this.#isCurrent(did, entry, generation)) {
					throw new Error(`Account was removed before the edit was saved`);
				}

				const next = edit(current);

				if (next !== current) {
					await remote.write(next);
				}

				settle();
				this.#commit(did, entry, generation, next);
			});
		} catch (err) {
			settle();

			// The write may have gone through even though we never heard back, so
			// don't trust what we have for long.
			if (entry.cached) {
				entry.cached = { ...entry.cached, readAt: 0 };
			}

			entry.updateView();
			throw err;
		}
	}

	/** Reads accounts that this tab hasn't read yet, and forgets removed ones. */
	syncAccounts(dids: Did[]): void {
		const { storage } = this.#options;

		const known = new Set(this.#entries.keys());
		for (let i = 0, il = storage.length; i < il; i++) {
			const key = storage.key(i);

			if (key?.startsWith(STORAGE_PREFIX)) {
				known.add(key.slice(STORAGE_PREFIX.length) as Did);
			}
		}

		for (const did of known) {
			if (!dids.includes(did)) {
				this.#forget(did);
			}
		}

		for (const did of dids) {
			if (!this.#entry(did).attempted) {
				this.refresh(did).catch(noop);
			}
		}
	}

	/** Reads accounts whose last read was too long ago. */
	refreshStale(dids: Did[]): void {
		for (const did of dids) {
			const readAt = this.#entry(did).cached?.readAt ?? 0;

			if (this.#now() - readAt > STALE_TIME) {
				this.refresh(did).catch(noop);
			}
		}
	}

	/** Takes over what another tab has stored. */
	handleStorageEvent(ev: Pick<StorageEvent, 'key'>): void {
		if (!ev.key?.startsWith(STORAGE_PREFIX)) {
			return;
		}

		const entry = this.#entries.get(ev.key.slice(STORAGE_PREFIX.length) as Did);

		if (entry) {
			entry.read = false;
			// Not the event's value: we may have stored something newer since.
			entry.setCached(parseCached(this.#options.storage.getItem(ev.key)));
		}
	}

	#entry(did: Did): Entry {
		let entry = this.#entries.get(did);

		if (!entry) {
			entry = new Entry(parseCached(this.#options.storage.getItem(STORAGE_PREFIX + did)));
			this.#entries.set(did, entry);
		}

		return entry;
	}

	async #withRemote<T>(did: Did, fn: (remote: PreferencesRemote) => Promise<T>): Promise<T> {
		// Connecting can take a while, don't make other tabs wait on it.
		const remote = await this.#options.connect(did);

		return await this.#options.runExclusive(STORAGE_PREFIX + did, () => fn(remote));
	}

	/** Whether the account is still signed in, and wasn't removed since `generation`. */
	#isCurrent(did: Did, entry: Entry, generation: number): boolean {
		return entry.generation === generation && this.#options.isSignedIn(did);
	}

	/** Stores a list that's known to be on the server. Call while holding the lock. */
	#commit(did: Did, entry: Entry, generation: number, prefs: RawPreference[]) {
		if (!this.#isCurrent(did, entry, generation)) {
			return;
		}

		const cached: Cached = {
			$version: 1,
			readAt: this.#now(),
			preferences: prefs.filter(isUsedPreference),
		};

		try {
			this.#options.storage.setItem(STORAGE_PREFIX + did, JSON.stringify(cached));
		} catch {
			// Out of space. The server has the list and so do we, carry on.
		}

		entry.read = true;
		entry.setCached(cached);
	}

	#forget(did: Did) {
		this.#options.storage.removeItem(STORAGE_PREFIX + did);
		this.#entries.get(did)?.reset();
	}
}

/** Queues within this tab only. */
export const createLocalRunner = (): ExclusiveRunner => {
	const tails = new Map<string, Promise<unknown>>();

	return (name, fn) => {
		const promise = (tails.get(name) ?? Promise.resolve()).then(fn);
		tails.set(name, promise.catch(noop));

		return promise;
	};
};

const noop = () => {};

const isRawPreferences = (value: unknown): value is RawPreference[] => {
	return Array.isArray(value) && value.every((pref) => typeof pref?.$type === 'string');
};

/** Refuses anything that isn't a proper list, as it'd be used to overwrite the real one. */
const readList = async (remote: PreferencesRemote): Promise<RawPreference[]> => {
	const prefs: unknown = await remote.read();

	if (!isRawPreferences(prefs)) {
		throw new TypeError(`Server returned invalid preferences`);
	}

	return prefs;
};

const parseCached = (raw: string | null): Cached | undefined => {
	if (raw === null) {
		return;
	}

	try {
		const value = JSON.parse(raw) as Cached | null;

		if (value?.$version === 1 && typeof value.readAt === 'number' && isRawPreferences(value.preferences)) {
			return value;
		}
	} catch {}
};
