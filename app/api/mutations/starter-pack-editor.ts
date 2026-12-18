import type { ComAtprotoRepoApplyWrites } from '@atcute/atproto';
import type {
	AppBskyGraphList,
	AppBskyGraphListitem,
	AppBskyGraphStarterpack,
	AppBskyRichtextFacet,
} from '@atcute/bluesky';
import { ClientResponseError, ok } from '@atcute/client';
import type { $type, Did, ResourceUri } from '@atcute/lexicons';
import * as TID from '@atcute/tid';

import { chunked } from '~/utils/misc';

import { multiagent } from '../globals/agent';
import { graphemeLen } from '../richtext/intl';
import { type SignalizedProfile, mergeProfile } from '../stores/profiles';
import { getCurrentDate, getRecordId } from '../utils/misc';

/** These match the official app's normal limits */
export const STARTER_PACK_MIN_PEOPLE = 8;
export const STARTER_PACK_MAX_PEOPLE = 150;
export const STARTER_PACK_MAX_FEEDS = 3;
export const STARTER_PACK_MAX_NAME_LENGTH = 50;
export const STARTER_PACK_MAX_DESCRIPTION_LENGTH = 300;

export interface StarterPackDraftSummary {
	/** The account the pack belongs to, always one of its people */
	creator: Did;
	name: string;
	/** In graphemes */
	descriptionLength: number;
	people: Did[];
	/** People who opted out of the pack, they stay on its list but don't count */
	optedOut: ReadonlySet<Did>;
	feeds: number;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** How many people count towards a pack's limits, its creator included */
export const countStarterPackPeople = (creator: Did, people: Iterable<Did>, optedOut: ReadonlySet<Did>) => {
	const counted = new Set<Did>([creator]);

	for (const did of people) {
		if (!optedOut.has(did)) {
			counted.add(did);
		}
	}

	return counted.size;
};

/** How many people a pack can have. A pack made elsewhere can be over the limit already, it just can't grow. */
export const getStarterPackPeopleLimit = (original?: { peopleCount: number }) => {
	return original && original.peopleCount > STARTER_PACK_MAX_PEOPLE
		? original.peopleCount
		: STARTER_PACK_MAX_PEOPLE;
};

/**
 * Returns why the draft can't be saved, or `undefined` if it can.
 * @param original The pack as it was before editing, if it exists already
 */
export const getSaveBlocker = (
	draft: StarterPackDraftSummary,
	original?: { peopleCount: number },
): string | undefined => {
	const name = draft.name.trim();
	if (name === '') {
		return `Give the pack a name to save`;
	}

	const nameLength = graphemeLen(name);
	if (nameLength > STARTER_PACK_MAX_NAME_LENGTH) {
		return `Shorten the name by ${plural(nameLength - STARTER_PACK_MAX_NAME_LENGTH, 'character', 'characters')} to save`;
	}

	if (draft.descriptionLength > STARTER_PACK_MAX_DESCRIPTION_LENGTH) {
		const over = draft.descriptionLength - STARTER_PACK_MAX_DESCRIPTION_LENGTH;
		return `Shorten the description by ${plural(over, 'character', 'characters')} to save`;
	}

	const count = countStarterPackPeople(draft.creator, draft.people, draft.optedOut);

	if (count < STARTER_PACK_MIN_PEOPLE) {
		return `Add ${plural(STARTER_PACK_MIN_PEOPLE - count, 'more person', 'more people')} to save`;
	}

	const limit = getStarterPackPeopleLimit(original);
	if (count > limit) {
		const remove = plural(count - limit, 'person', 'people');

		return limit === STARTER_PACK_MAX_PEOPLE
			? `Remove ${remove} to save, up to ${limit} are allowed`
			: `Remove ${remove} to save, this pack can't grow past ${limit}`;
	}

	if (draft.feeds > STARTER_PACK_MAX_FEEDS) {
		return `Remove ${plural(draft.feeds - STARTER_PACK_MAX_FEEDS, 'feed', 'feeds')} to save, up to ${STARTER_PACK_MAX_FEEDS} are allowed`;
	}
};

const LIST_COLLECTION = 'app.bsky.graph.list';
const LISTITEM_COLLECTION = 'app.bsky.graph.listitem';
const STARTERPACK_COLLECTION = 'app.bsky.graph.starterpack';

/** Either all or none of the writes in a batch go through */
const CHUNK_SIZE = 100;

export interface StarterPackPerson {
	profile: SignalizedProfile;
	/** Whether they opted out of the pack. Bluesky only says so to the list's owner. */
	optedOut: boolean;
}

/** Goes through every page of a list, and returns the people on it, each of them once */
export const loadListPeople = async (
	uid: Did,
	list: ResourceUri,
	signal?: AbortSignal,
): Promise<StarterPackPerson[]> => {
	const { rpc } = await multiagent.connect(uid);

	const people = new Map<Did, StarterPackPerson>();
	let cursor: string | undefined;

	do {
		const data = await ok(
			rpc.get('app.bsky.graph.getList', {
				signal: signal,
				params: { list: list, limit: 100, cursor: cursor },
			}),
		);

		for (const item of data.items) {
			const did = item.subject.did;

			if (!people.has(did)) {
				people.set(did, { profile: mergeProfile(uid, item.subject), optedOut: !!item.subjectOptedOut });
			}
		}

		cursor = data.cursor;
	} while (cursor);

	return [...people.values()];
};

export interface StarterPackDraft {
	name: string;
	/** Empty for none */
	description: string;
	descriptionFacets: AppBskyRichtextFacet.Main[] | undefined;
	feeds: ResourceUri[];
	/** The creator is always included, whether or not they're here */
	people: Did[];
	/** People who opted out of the pack. They're never added to it again. */
	optedOut: ReadonlySet<Did>;
}

/** A list's name is limited in bytes, which a pack's name in some scripts can go over */
const LIST_NAME_MAX_BYTES = 64;

const encoder = new TextEncoder();

/** Cuts a pack's name to fit its list, between characters */
const fitListName = (name: string) => {
	if (encoder.encode(name).byteLength <= LIST_NAME_MAX_BYTES) {
		return name;
	}

	const chars =
		typeof Intl.Segmenter === 'function'
			? Array.from(new Intl.Segmenter().segment(name), (s) => s.segment)
			: Array.from(name);

	let result = '';
	for (const char of chars) {
		if (encoder.encode(result + char).byteLength > LIST_NAME_MAX_BYTES) {
			break;
		}

		result += char;
	}

	return result;
};

const TEXT_FIELDS = ['name', 'description', 'descriptionFacets'] as const;

const isNotFound = (err: unknown) => err instanceof ClientResponseError && err.error === 'RecordNotFound';

/** Sets the text fields of a record, leaving out the ones that are empty */
const withText = <T extends { name: string; description?: string; descriptionFacets?: unknown }>(
	record: T,
	draft: StarterPackDraft,
): T => {
	const next = { ...record, name: draft.name.trim() };

	if (draft.description) {
		next.description = draft.description;
	} else {
		delete next.description;
	}

	if (draft.description && draft.descriptionFacets?.length) {
		next.descriptionFacets = draft.descriptionFacets;
	} else {
		delete next.descriptionFacets;
	}

	return next;
};

/**
 * Saves a starter pack to the account's repo, or deletes it. Without `existing`, it
 * makes a new one. Saving again after a failure picks up where it stopped, without a
 * second pack or anyone on it twice.
 */
export const createStarterPackWriter = (uid: Did, existing?: { uri: ResourceUri; list: ResourceUri }) => {
	const uri = existing?.uri ?? (`at://${uid}/${STARTERPACK_COLLECTION}/${TID.now()}` as ResourceUri);
	const list = existing?.list ?? (`at://${uid}/${LIST_COLLECTION}/${TID.now()}` as ResourceUri);
	const createdAt = getCurrentDate();

	/**
	 * The list's items, as last known. A new list has none, and they're read from the
	 * repo again after any failure, since a failed write might have gone through.
	 */
	let items: Map<Did, string[]> | undefined = existing ? undefined : new Map();

	const connect = () => multiagent.connect(uid);

	const getRecord = async <T>(collection: string, rkey: string) => {
		const { rpc } = await connect();

		try {
			const data = await ok(
				rpc.get('com.atproto.repo.getRecord', {
					params: { repo: uid, collection: collection as any, rkey: rkey },
				}),
			);

			return { value: data.value as T, cid: data.cid };
		} catch (err) {
			if (isNotFound(err)) {
				return undefined;
			}

			throw err;
		}
	};

	/** Writes the record only if it differs from what's there */
	const putRecord = async <T>(
		collection: string,
		rkey: string,
		prev: { value: T; cid?: string } | undefined,
		next: T,
	) => {
		if (prev && JSON.stringify(prev.value) === JSON.stringify(next)) {
			return;
		}

		const { rpc } = await connect();

		await ok(
			rpc.post('com.atproto.repo.putRecord', {
				input: {
					repo: uid,
					collection: collection as any,
					rkey: rkey,
					record: next as any,
					swapRecord: prev ? prev.cid : null,
				},
			}),
		);
	};

	/** Reads the list's items from the repo, which has them all right away, unlike the AppView */
	const readItems = async () => {
		const { rpc } = await connect();

		const found = new Map<Did, string[]>();
		let cursor: string | undefined;

		do {
			const data = await ok(
				rpc.get('com.atproto.repo.listRecords', {
					params: { repo: uid, collection: LISTITEM_COLLECTION, limit: 100, cursor: cursor },
				}),
			);

			for (const record of data.records) {
				const value = record.value as AppBskyGraphListitem.Main;

				if (value.list === list) {
					const rkeys = found.get(value.subject);
					const rkey = getRecordId(record.uri);

					if (rkeys) {
						rkeys.push(rkey);
					} else {
						found.set(value.subject, [rkey]);
					}
				}
			}

			cursor = data.records.length > 0 ? data.cursor : undefined;
		} while (cursor);

		return found;
	};

	type Write =
		| $type.enforce<ComAtprotoRepoApplyWrites.Create>
		| $type.enforce<ComAtprotoRepoApplyWrites.Delete>;

	const applyWrites = async (writes: Write[]) => {
		const { rpc } = await connect();

		for (const chunk of chunked(writes, CHUNK_SIZE)) {
			try {
				await ok(rpc.post('com.atproto.repo.applyWrites', { input: { repo: uid, writes: chunk } }));
			} catch (err) {
				items = undefined;
				throw err;
			}

			if (items) {
				for (const write of chunk) {
					if (write.$type === 'com.atproto.repo.applyWrites#create') {
						const did = (write.value as AppBskyGraphListitem.Main).subject;
						items.set(did, [...(items.get(did) ?? []), write.rkey!]);
					} else {
						for (const [did, rkeys] of items) {
							const next = rkeys.filter((rkey) => rkey !== write.rkey);

							if (next.length === 0) {
								items.delete(did);
							} else if (next.length !== rkeys.length) {
								items.set(did, next);
							}
						}
					}
				}
			}
		}
	};

	const deleteItem = (rkey: string): Write => ({
		$type: 'com.atproto.repo.applyWrites#delete',
		collection: LISTITEM_COLLECTION,
		rkey: rkey,
	});

	return {
		uri,
		list,

		async save(draft: StarterPackDraft): Promise<void> {
			const prevPack = await getRecord<AppBskyGraphStarterpack.Main>(
				STARTERPACK_COLLECTION,
				getRecordId(uri),
			);
			const nextPack = withText<AppBskyGraphStarterpack.Main>(
				prevPack?.value ?? { $type: STARTERPACK_COLLECTION, name: '', list: list, createdAt: createdAt },
				draft,
			);

			const isTextChanged =
				!prevPack ||
				TEXT_FIELDS.some((key) => JSON.stringify(prevPack.value[key]) !== JSON.stringify(nextPack[key]));

			// 1. The list, which isn't public on its own. Its text follows the pack's, but a
			// pack made elsewhere can have a list with other text, which is left alone.
			{
				const prev = await getRecord<AppBskyGraphList.Main>(LIST_COLLECTION, getRecordId(list));

				if (!prev || isTextChanged) {
					const next = withText<AppBskyGraphList.Main>(
						prev?.value ?? {
							$type: LIST_COLLECTION,
							purpose: 'app.bsky.graph.defs#referencelist',
							name: '',
							createdAt: createdAt,
						},
						draft,
					);

					next.name = fitListName(next.name);
					await putRecord(LIST_COLLECTION, getRecordId(list), prev, next);
				}
			}

			// 2. Its people: only who was added or removed, and never someone who opted out
			{
				items ??= await readItems();

				const wanted = new Set<Did>([uid, ...draft.people]);
				const writes: Write[] = [];

				for (const [did, rkeys] of items) {
					// Anyone on it twice is removed once
					for (const rkey of wanted.has(did) ? rkeys.slice(1) : rkeys) {
						writes.push(deleteItem(rkey));
					}
				}

				const date = getCurrentDate();

				for (const did of wanted) {
					if (!items.has(did) && !draft.optedOut.has(did)) {
						const record: AppBskyGraphListitem.Main = {
							$type: LISTITEM_COLLECTION,
							subject: did,
							list: list,
							createdAt: date,
						};

						writes.push({
							$type: 'com.atproto.repo.applyWrites#create',
							collection: LISTITEM_COLLECTION,
							rkey: TID.now(),
							value: record,
						});
					}
				}

				await applyWrites(writes);
			}

			// 3. The pack, which makes it all public
			{
				// Only rewritten when they change. The official app writes whole feed views here,
				// a plain reference is all the record needs.
				const prevFeeds = (prevPack?.value.feeds ?? []).map((feed) => feed.uri);
				if (prevFeeds.join() !== draft.feeds.join()) {
					if (draft.feeds.length > 0) {
						nextPack.feeds = draft.feeds.map((feed) => ({ uri: feed }));
					} else {
						delete nextPack.feeds;
					}
				}

				await putRecord(STARTERPACK_COLLECTION, getRecordId(uri), prevPack, nextPack);
			}
		},

		/** Deletes the pack first, so that it's gone even if the rest fails */
		async delete(): Promise<void> {
			const { rpc } = await connect();

			await ok(
				rpc.post('com.atproto.repo.deleteRecord', {
					input: { repo: uid, collection: STARTERPACK_COLLECTION, rkey: getRecordId(uri) },
				}),
			);

			items = await readItems();
			await applyWrites([...items.values()].flat().map(deleteItem));

			await ok(
				rpc.post('com.atproto.repo.deleteRecord', {
					input: { repo: uid, collection: LIST_COLLECTION, rkey: getRecordId(list) },
				}),
			);
		},
	};
};
