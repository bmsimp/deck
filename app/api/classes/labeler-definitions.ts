import { batch } from 'solid-js';

import type { Did } from '@atcute/lexicons';

import { EQUALS_DEQUAL } from '~/utils/dequal';
import { signal } from '~/utils/signals';

import type { ModerationService } from '../moderation';
import { createUnknownLabeler } from '../moderation/options';

export interface LabelerDefinitionsOptions {
	/** Labelers that don't exist are left out of the result. */
	fetch: (dids: Did[]) => Promise<ModerationService[]>;
	storage: Pick<Storage, 'getItem' | 'setItem'>;
	now?: () => number;
}

interface Stored {
	$version: 1;
	/** When all of them were last read. */
	updatedAt: number;
	labelers: ModerationService[];
}

const STORAGE_KEY = 'labelers';

/** Keeps the URL of a single request reasonably short. */
const MAX_PER_REQUEST = 25;

class Entry {
	readonly value = signal<ModerationService | undefined>(undefined, EQUALS_DEQUAL);
	readonly failed = signal(false);
	loading = false;
}

/**
 * Names and label definitions of labelers. They're public and the same for
 * everyone, so accounts share them; what an account thinks of those labels is in
 * its preferences.
 */
export class LabelerDefinitions {
	#options: LabelerDefinitionsOptions;
	#now: () => number;

	#entries = new Map<Did, Entry>();

	readonly #updatedAt = signal(0);

	constructor(options: LabelerDefinitionsOptions) {
		this.#options = options;
		this.#now = options.now ?? Date.now;

		const stored = this.#read();

		if (stored) {
			this.#load(stored);
		}
	}

	/** When all of them were last read from the server. Reactive. */
	get updatedAt(): number {
		return this.#updatedAt.value;
	}

	/** `undefined` if it isn't known. Reactive. */
	get(did: Did): ModerationService | undefined {
		return this.#entry(did).value.value;
	}

	/** Whether it isn't known because reading it failed. Reactive. */
	hasFailed(did: Did): boolean {
		const entry = this.#entry(did);
		return entry.failed.value && entry.value.value === undefined;
	}

	/** Reads the ones that aren't known, and haven't failed before. */
	ensure(dids: Did[]): Promise<void> {
		return this.#fetch(
			dids.filter((did) => {
				const entry = this.#entry(did);
				return !entry.loading && !entry.failed.peek() && entry.value.peek() === undefined;
			}),
		);
	}

	/** Reads the ones that failed before. */
	retry(dids: Did[]): Promise<void> {
		return this.#fetch(
			dids.filter((did) => {
				const entry = this.#entry(did);
				return !entry.loading && entry.failed.peek() && entry.value.peek() === undefined;
			}),
		);
	}

	/** Reads all of these again, and forgets any other. */
	async refresh(dids: Did[]): Promise<void> {
		// Before reading, as others can be added while that's going on
		this.#write(dids, false);
		batch(() => {
			for (const [did, entry] of this.#entries) {
				if (!dids.includes(did)) {
					entry.value.value = undefined;
					entry.failed.value = false;
				}
			}
		});

		await this.#fetch(dids.filter((did) => !this.#entry(did).loading));

		this.#updatedAt.value = this.#now();
		this.#write([]);
	}

	/** Takes over what another tab has stored. */
	handleStorageEvent(ev: Pick<StorageEvent, 'key'>): void {
		if (ev.key === STORAGE_KEY) {
			const stored = this.#read();

			if (stored) {
				this.#load(stored);
			}
		}
	}

	#entry(did: Did): Entry {
		let entry = this.#entries.get(did);

		if (!entry) {
			this.#entries.set(did, (entry = new Entry()));
		}

		return entry;
	}

	async #fetch(dids: Did[]): Promise<void> {
		const chunks: Did[][] = [];

		for (let i = 0; i < dids.length; i += MAX_PER_REQUEST) {
			chunks.push(dids.slice(i, i + MAX_PER_REQUEST));
		}

		if (chunks.length === 0) {
			return;
		}

		for (const did of dids) {
			this.#entry(did).loading = true;
		}

		await Promise.all(
			chunks.map(async (chunk) => {
				let labelers: Map<Did, ModerationService> | undefined;

				try {
					labelers = new Map((await this.#options.fetch(chunk)).map((labeler) => [labeler.did, labeler]));
				} catch {}

				batch(() => {
					for (const did of chunk) {
						const entry = this.#entry(did);
						entry.loading = false;

						if (labelers) {
							// Keep the definitions of one that's gone, its labels may still be around
							entry.value.value = labelers.get(did) ?? {
								...(entry.value.peek() ?? createUnknownLabeler(did)),
								deleted: true,
							};
						}

						entry.failed.value = !labelers;
					}
				});
			}),
		);

		this.#write(dids);
	}

	/** Stores what's known about `dids`, next to others that are stored already. */
	#write(dids: Did[], keepOthers = true) {
		const known = new Map<Did, ModerationService>();

		if (keepOthers) {
			for (const labeler of this.#read()?.labelers ?? []) {
				known.set(labeler.did, labeler);
			}
		}

		for (const did of dids) {
			const labeler = this.#entry(did).value.peek();

			if (labeler) {
				known.set(did, labeler);
			}
		}

		const stored: Stored = {
			$version: 1,
			updatedAt: this.#updatedAt.peek(),
			labelers: [...known.values()],
		};

		try {
			this.#options.storage.setItem(STORAGE_KEY, JSON.stringify(stored));
		} catch {
			// Out of space. They can always be read again.
		}
	}

	#read(): Stored | undefined {
		const raw = this.#options.storage.getItem(STORAGE_KEY);
		if (raw === null) {
			return;
		}

		try {
			const value = JSON.parse(raw) as Stored | null;

			if (value?.$version === 1 && typeof value.updatedAt === 'number' && Array.isArray(value.labelers)) {
				return value;
			}
		} catch {}
	}

	#load(stored: Stored) {
		batch(() => {
			this.#updatedAt.value = stored.updatedAt;

			for (const labeler of stored.labelers) {
				const entry = this.#entry(labeler.did);

				entry.value.value = labeler;
				entry.failed.value = false;
			}
		});
	}
}
