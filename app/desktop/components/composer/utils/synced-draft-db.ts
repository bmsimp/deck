import { type DBSchema, type IDBPDatabase, openDB } from 'idb';

import type { Did } from '@atcute/lexicons';

import type { DraftDetails, DraftMedia } from './synced-draft';

// What synced drafts need this browser to keep. It's apart from `skeetdrafts`
// because older versions of the app can't open that one if its version is raised.

interface StoredMedia extends DraftMedia {
	uid: Did;
	savedAt: number;
}

interface StoredDetails extends DraftDetails {
	uid: Did;
	id: string;
	savedAt: number;
}

interface SyncedDraftDB extends DBSchema {
	/** By path */
	media: {
		key: string;
		value: StoredMedia;
		indexes: { uid: Did };
	};
	/** By account and then draft */
	details: {
		key: [uid: Did, id: string];
		value: StoredDetails;
		indexes: { uid: Did };
	};
	meta: {
		key: 'deviceId';
		value: string;
	};
}

let dbp: Promise<IDBPDatabase<SyncedDraftDB>> | undefined;

const getDb = () => {
	return (dbp ??= openDB<SyncedDraftDB>('skeetdrafts-synced', 1, {
		upgrade(db, oldVersion) {
			if (oldVersion < 1) {
				db.createObjectStore('media').createIndex('uid', 'uid');
				db.createObjectStore('details').createIndex('uid', 'uid');
				db.createObjectStore('meta');
			}
		},
	}).catch((err) => {
		// Let the next attempt start over
		dbp = undefined;
		throw err;
	}));
};

/** Identifies this browser in the drafts that it saves. */
export const getDeviceId = async (): Promise<string> => {
	const tx = (await getDb()).transaction('meta', 'readwrite');

	let id = await tx.store.get('deviceId');
	if (id === undefined) {
		id = crypto.randomUUID();
		await tx.store.put(id, 'deviceId');
	}

	await tx.done;
	return id;
};

export const getMedia = async (paths: string[]): Promise<Map<string, DraftMedia>> => {
	const found = new Map<string, DraftMedia>();

	if (paths.length > 0) {
		const tx = (await getDb()).transaction('media');

		await Promise.all(
			paths.map(async (path) => {
				const stored = await tx.store.get(path);
				if (stored) {
					found.set(path, { file: stored.file, ratio: stored.ratio });
				}
			}),
		);
	}

	return found;
};

/** Returns the paths that weren't there yet. */
export const putMedia = async (uid: Did, media: ReadonlyMap<string, DraftMedia>): Promise<string[]> => {
	const added: string[] = [];

	if (media.size > 0) {
		const tx = (await getDb()).transaction('media', 'readwrite');

		await Promise.all([
			...Array.from(media, async ([path, { file, ratio }]) => {
				if ((await tx.store.getKey(path)) === undefined) {
					added.push(path);
					await tx.store.put({ uid, savedAt: Date.now(), file, ratio }, path);
				}
			}),
			tx.done,
		]);
	}

	return added;
};

export const deleteMedia = async (paths: string[]): Promise<void> => {
	if (paths.length > 0) {
		const tx = (await getDb()).transaction('media', 'readwrite');
		await Promise.all([...paths.map((path) => tx.store.delete(path)), tx.done]);
	}
};

export const getDetails = async (uid: Did, id: string): Promise<DraftDetails | undefined> => {
	return (await getDb()).get('details', [uid, id]);
};

export const putDetails = async (uid: Did, id: string, { draft, posts }: DraftDetails): Promise<void> => {
	await (await getDb()).put('details', { uid, id, savedAt: Date.now(), draft, posts }, [uid, id]);
};

export const deleteDetails = async (uid: Did, ids: string[]): Promise<void> => {
	if (ids.length > 0) {
		const tx = (await getDb()).transaction('details', 'readwrite');
		await Promise.all([...ids.map((id) => tx.store.delete([uid, id])), tx.done]);
	}
};

export interface StoredDraftData {
	media: { path: string; savedAt: number }[];
	details: { id: string; savedAt: number }[];
}

/** Everything that's kept for an account. */
export const getStored = async (uid: Did): Promise<StoredDraftData> => {
	const tx = (await getDb()).transaction(['media', 'details']);

	const media: StoredDraftData['media'] = [];
	for await (const cursor of tx.objectStore('media').index('uid').iterate(uid)) {
		media.push({ path: cursor.primaryKey, savedAt: cursor.value.savedAt });
	}

	const details = await tx.objectStore('details').index('uid').getAll(uid);

	return { media, details: details.map(({ id, savedAt }) => ({ id, savedAt })) };
};
