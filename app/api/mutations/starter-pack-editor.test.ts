import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Did, ResourceUri } from '@atcute/lexicons';

import {
	type StarterPackDraft,
	createStarterPackWriter,
	getSaveBlocker,
	loadListPeople,
} from './starter-pack-editor';

const UID: Did = 'did:plc:mememememememememememe';

const people = (length: number, prefix = 'p'): Did[] =>
	Array.from({ length }, (_, i) => `did:plc:${prefix}${i}` as Did);

const draft = (over: Partial<Parameters<typeof getSaveBlocker>[0]> = {}) => ({
	creator: UID as Did,
	name: 'My pack',
	descriptionLength: 0,
	people: people(7),
	optedOut: new Set<Did>(),
	feeds: 0,
	...over,
});

describe('what keeps a draft from being saved', () => {
	it('allows a pack of 8 people counting its creator', () => {
		expect(getSaveBlocker(draft())).toBeUndefined();
	});

	it('needs 8 people, counting the creator once', () => {
		expect(getSaveBlocker(draft({ people: people(6) }))).toBe('Add 1 more person to save');
		expect(getSaveBlocker(draft({ people: [UID, ...people(6)] }))).toBe('Add 1 more person to save');
		expect(getSaveBlocker(draft({ people: [] }))).toBe('Add 7 more people to save');
	});

	it("doesn't count people who opted out", () => {
		const list = people(8);
		expect(getSaveBlocker(draft({ people: list, optedOut: new Set([list[0], list[1]]) }))).toBe(
			'Add 1 more person to save',
		);
	});

	it('allows up to 150 people in a new pack', () => {
		expect(getSaveBlocker(draft({ people: people(149) }))).toBeUndefined();
		expect(getSaveBlocker(draft({ people: people(152) }))).toBe(
			'Remove 3 people to save, up to 150 are allowed',
		);
	});

	it("lets a pack that already has more than 150 people be saved as long as it doesn't grow", () => {
		const original = 170;
		expect(getSaveBlocker(draft({ people: people(169) }), { peopleCount: original })).toBeUndefined();
		expect(getSaveBlocker(draft({ people: people(160) }), { peopleCount: original })).toBeUndefined();
		expect(getSaveBlocker(draft({ people: people(170) }), { peopleCount: original })).toBe(
			"Remove 1 person to save, this pack can't grow past 170",
		);
	});

	it('needs a name of up to 50 characters', () => {
		expect(getSaveBlocker(draft({ name: '  ' }))).toBe('Give the pack a name to save');
		expect(getSaveBlocker(draft({ name: 'a'.repeat(50) }))).toBeUndefined();
		expect(getSaveBlocker(draft({ name: 'a'.repeat(53) }))).toBe('Shorten the name by 3 characters to save');
		expect(getSaveBlocker(draft({ name: '👩‍👩‍👧'.repeat(50) }))).toBeUndefined();
	});

	it('needs a description of up to 300 characters and up to 3 feeds', () => {
		expect(getSaveBlocker(draft({ descriptionLength: 301 }))).toBe(
			'Shorten the description by 1 character to save',
		);
		expect(getSaveBlocker(draft({ feeds: 3 }))).toBeUndefined();
		expect(getSaveBlocker(draft({ feeds: 4 }))).toBe('Remove 1 feed to save, up to 3 are allowed');
	});
});

interface Call {
	name: string;
	input: any;
}

/**
 * Keeps one repo's records like a PDS does, and the list views like the AppView does.
 * It can be told to fail a call, and whether the failed call went through anyway.
 */
const server = vi.hoisted(() => ({
	records: new Map<string, { value: any; cid: string }>(),
	/** Who opted out of which list, as the AppView shows it to the list's owner */
	optedOut: new Set<string>(),
	calls: [] as { name: string; input: any }[],
	/** Fails the matching write. If `committed`, it goes through but still looks failed. */
	fail: undefined as
		| undefined
		| { when: (call: { name: string; input: any }) => boolean; committed?: boolean },
	revision: 0,
}));

vi.mock('../globals/agent', () => {
	const respond = (data: any) => ({ ok: true, status: 200, headers: new Headers(), data });
	const failure = (error: string, status = 400) => ({
		ok: false,
		status,
		headers: new Headers(),
		data: { error },
	});

	const uriOf = (repo: string, collection: string, rkey: string) => `at://${repo}/${collection}/${rkey}`;

	const byCollection = (repo: string, collection: string) =>
		[...server.records.entries()]
			.filter(([uri]) => uri.startsWith(`at://${repo}/${collection}/`))
			.sort(([a], [b]) => (a < b ? -1 : 1));

	const put = (uri: string, value: any) =>
		server.records.set(uri, { value, cid: `bafy${++server.revision}` });

	return {
		multiagent: {
			connect: async () => ({
				rpc: {
					get: async (name: string, { params }: { params: any }) => {
						switch (name) {
							case 'com.atproto.repo.getRecord': {
								const uri = uriOf(params.repo, params.collection, params.rkey);
								const record = server.records.get(uri);
								return record ? respond({ uri, ...record }) : failure('RecordNotFound');
							}
							case 'com.atproto.repo.listRecords': {
								expect(params.limit).toBeLessThanOrEqual(100);
								const all = byCollection(params.repo, params.collection);
								const start = Number(params.cursor ?? 0);
								const end = start + params.limit;
								return respond({
									cursor: end < all.length ? `${end}` : undefined,
									records: all.slice(start, end).map(([uri, { value, cid }]) => ({ uri, cid, value })),
								});
							}
							case 'app.bsky.graph.getList': {
								expect(params.limit).toBeLessThanOrEqual(100);
								const [, , repo] = params.list.split('/');
								const all = byCollection(repo, 'app.bsky.graph.listitem').filter(
									([, { value }]) => value.list === params.list,
								);
								const start = Number(params.cursor ?? 0);
								const end = start + params.limit;
								return respond({
									cursor: end < all.length ? `${end}` : undefined,
									list: { uri: params.list, name: 'List' },
									items: all.slice(start, end).map(([uri, { value }]) => ({
										uri,
										subject: { did: value.subject, handle: `${value.subject.slice(8)}.test` },
										subjectOptedOut: server.optedOut.has(`${params.list} ${value.subject}`) || undefined,
									})),
								});
							}
						}

						throw new Error(`unexpected query ${name}`);
					},
					post: async (name: string, { input }: { input: any }) => {
						const call = { name, input };
						server.calls.push(call);

						const fail = server.fail?.when(call);
						if (fail && !server.fail!.committed) {
							return failure('InternalServerError', 500);
						}

						switch (name) {
							case 'com.atproto.repo.putRecord': {
								const uri = uriOf(input.repo, input.collection, input.rkey);
								// `null` means that there mustn't be one yet
								if (
									input.swapRecord !== undefined &&
									(server.records.get(uri)?.cid ?? null) !== input.swapRecord
								) {
									return failure('InvalidSwap');
								}
								put(uri, input.record);
								break;
							}
							case 'com.atproto.repo.deleteRecord': {
								server.records.delete(uriOf(input.repo, input.collection, input.rkey));
								break;
							}
							case 'com.atproto.repo.applyWrites': {
								expect(input.writes.length).toBeLessThanOrEqual(100);
								for (const write of input.writes) {
									const uri = uriOf(input.repo, write.collection, write.rkey);
									if (write.$type === 'com.atproto.repo.applyWrites#create') {
										if (server.records.has(uri)) {
											throw new Error(`record exists: ${uri}`);
										}
										put(uri, write.value);
									} else if (write.$type === 'com.atproto.repo.applyWrites#delete') {
										server.records.delete(uri);
									} else {
										throw new Error(`unexpected write ${write.$type}`);
									}
								}
								break;
							}
							default:
								throw new Error(`unexpected procedure ${name}`);
						}

						return fail ? failure('InternalServerError', 500) : respond({});
					},
				},
			}),
		},
	};
});

const FEED_A = 'at://did:plc:feeds/app.bsky.feed.generator/a' as ResourceUri;
const FEED_B = 'at://did:plc:feeds/app.bsky.feed.generator/b' as ResourceUri;

const collection = (name: string) =>
	[...server.records.entries()]
		.filter(([uri]) => uri.startsWith(`at://${UID}/${name}/`))
		.map(([uri, { value }]) => ({ uri, value }));

const packs = () => collection('app.bsky.graph.starterpack');
const lists = () => collection('app.bsky.graph.list');
const members = (list: string) =>
	collection('app.bsky.graph.listitem')
		.filter(({ value }) => value.list === list)
		.map(({ value }) => value.subject as Did)
		.sort();

const sorted = (dids: Did[]) => [...dids].sort();

/** Which collection each successful write went to, in order */
const writeOrder = () => {
	const order: string[] = [];
	for (const { name, input } of server.calls) {
		const collections =
			name === 'com.atproto.repo.applyWrites'
				? input.writes.map((write: any) => write.collection)
				: [input.collection];

		for (const collection of collections) {
			if (order.at(-1) !== collection) {
				order.push(collection);
			}
		}
	}
	return order;
};

const newDraft = (over: Partial<StarterPackDraft> = {}): StarterPackDraft => ({
	name: 'Cat people',
	description: 'People who post cats',
	descriptionFacets: undefined,
	feeds: [FEED_A],
	people: people(9, 'cat'),
	optedOut: new Set(),
	...over,
});

beforeEach(() => {
	server.records.clear();
	server.optedOut.clear();
	server.calls = [];
	server.fail = undefined;
});

describe('creating a pack', () => {
	it('writes the list and its people before the pack that points at them', async () => {
		const draft = newDraft();
		const writer = createStarterPackWriter(UID);
		await writer.save(draft);

		expect(writeOrder()).toEqual([
			'app.bsky.graph.list',
			'app.bsky.graph.listitem',
			'app.bsky.graph.starterpack',
		]);

		expect(lists()).toEqual([
			{
				uri: writer.list,
				value: {
					$type: 'app.bsky.graph.list',
					purpose: 'app.bsky.graph.defs#referencelist',
					name: 'Cat people',
					description: 'People who post cats',
					createdAt: expect.any(String),
				},
			},
		]);

		expect(members(writer.list)).toEqual(sorted([UID, ...draft.people]));

		expect(packs()).toEqual([
			{
				uri: writer.uri,
				value: {
					$type: 'app.bsky.graph.starterpack',
					name: 'Cat people',
					description: 'People who post cats',
					list: writer.list,
					feeds: [{ uri: FEED_A }],
					createdAt: expect.any(String),
				},
			},
		]);
	});

	it("cuts the list's name to what a list allows, keeping the pack's name whole", async () => {
		const name = '猫が好きな人たちのための大切なスターターパック、みんなフォローしてね';
		const writer = createStarterPackWriter(UID);
		await writer.save(newDraft({ name }));

		expect(packs()[0].value.name).toBe(name);
		const listName: string = lists()[0].value.name;
		expect(new TextEncoder().encode(listName).byteLength).toBeLessThanOrEqual(64);
		expect(name.startsWith(listName)).toBe(true);
		expect(listName.length).toBe(21);
	});

	it('leaves out an empty description and no feeds', async () => {
		const writer = createStarterPackWriter(UID);
		await writer.save(newDraft({ description: '', feeds: [] }));

		expect(packs()[0].value).not.toHaveProperty('description');
		expect(packs()[0].value).not.toHaveProperty('feeds');
		expect(lists()[0].value).not.toHaveProperty('description');
	});

	describe('trying again after failing partway', () => {
		const draft = newDraft({ people: people(140, 'cat') });

		const isSecondBatch = (c: Call) =>
			c.name === 'com.atproto.repo.applyWrites' && c.input.writes[0].value?.subject !== UID;
		const isPack = (c: Call) => c.input.collection === 'app.bsky.graph.starterpack';

		it.each([
			['writing the list', (c: Call) => c.input.collection === 'app.bsky.graph.list', false],
			['the second batch of people', isSecondBatch, false],
			['the second batch of people, which went through anyway', isSecondBatch, true],
			['writing the pack', isPack, false],
			['writing the pack, which went through anyway', isPack, true],
		])('makes one pack with everyone once, after %s failed', async (_step, when, committed) => {
			const writer = createStarterPackWriter(UID);

			// Fails the first matching write only
			let failed = false;
			server.fail = { when: (call) => !failed && when(call) && (failed = true), committed };

			await expect(writer.save(draft)).rejects.toThrow();
			expect(failed).toBe(true);

			// Nothing is public until the pack is written
			if (when !== isPack) {
				expect(packs()).toEqual([]);
			}

			await writer.save(draft);

			expect(packs()).toHaveLength(1);
			expect(lists()).toHaveLength(1);
			expect(packs()[0].value.list).toBe(lists()[0].uri);
			expect(members(writer.list)).toEqual(sorted([UID, ...draft.people]));
		});
	});
});

/** Puts a pack in the repo, as another app might have written it */
const seedPack = (dids: Did[], record: Record<string, unknown> = {}) => {
	const list = `at://${UID}/app.bsky.graph.list/3kseedlist` as ResourceUri;
	const uri = `at://${UID}/app.bsky.graph.starterpack/3kseedpack` as ResourceUri;

	server.records.set(list, {
		cid: 'bafylist',
		value: {
			$type: 'app.bsky.graph.list',
			purpose: 'app.bsky.graph.defs#referencelist',
			name: 'Cat people',
			createdAt: '2024-06-01T00:00:00.000Z',
		},
	});

	dids.forEach((did, i) => {
		server.records.set(`at://${UID}/app.bsky.graph.listitem/3kseeditem${String(i).padStart(4, '0')}`, {
			cid: `bafyitem${i}`,
			value: { $type: 'app.bsky.graph.listitem', subject: did, list, createdAt: '2024-06-01T00:00:00.000Z' },
		});
	});

	server.records.set(uri, {
		cid: 'bafypack',
		value: {
			$type: 'app.bsky.graph.starterpack',
			name: 'Cat people',
			list,
			createdAt: '2024-06-01T00:00:00.000Z',
			// What the official app writes after editing
			feeds: [{ uri: FEED_A, cid: 'bafyfeed', displayName: 'Cats', creator: { did: 'did:plc:feeds' } }],
			...record,
		},
	});

	return { uri, list };
};

describe('editing a pack', () => {
	it('writes only the people who were added and removed', async () => {
		const before = [UID, ...people(10, 'cat')];
		const pack = seedPack(before);

		const after = [...before.filter((did) => did !== before[3] && did !== before[5]), ...people(2, 'dog')];

		const subjects = new Map(
			collection('app.bsky.graph.listitem').map(({ uri, value }) => [uri.split('/').pop(), value.subject]),
		);

		await createStarterPackWriter(UID, pack).save(
			newDraft({ people: after, feeds: [FEED_A], description: '' }),
		);

		const writes = server.calls.flatMap(({ name, input }) => {
			expect(name).toBe('com.atproto.repo.applyWrites');
			return input.writes.map((write: any) =>
				write.$type === 'com.atproto.repo.applyWrites#create'
					? `add ${write.value.subject}`
					: `remove ${subjects.get(write.rkey)}`,
			);
		});

		expect(writes.sort()).toEqual([
			'add did:plc:dog0',
			'add did:plc:dog1',
			`remove ${before[3]}`,
			`remove ${before[5]}`,
		]);
		expect(members(pack.list)).toEqual(sorted(after));
	});

	it("keeps the pack's createdAt and writes feeds as plain references", async () => {
		const pack = seedPack([UID, ...people(10, 'cat')], { description: 'Old' });

		await createStarterPackWriter(UID, pack).save(
			newDraft({
				name: 'Dog people',
				description: 'New',
				people: people(10, 'cat'),
				feeds: [FEED_B, FEED_A],
			}),
		);

		expect(packs()).toEqual([
			{
				uri: pack.uri,
				value: {
					$type: 'app.bsky.graph.starterpack',
					name: 'Dog people',
					description: 'New',
					list: pack.list,
					createdAt: '2024-06-01T00:00:00.000Z',
					feeds: [{ uri: FEED_B }, { uri: FEED_A }],
				},
			},
		]);

		expect(lists()[0].value).toMatchObject({
			name: 'Dog people',
			description: 'New',
			createdAt: '2024-06-01T00:00:00.000Z',
		});
	});

	it('leaves the pack and list records alone when only the people change', async () => {
		const pack = seedPack([UID, ...people(10, 'cat')]);
		const before = structuredClone(packs());

		await createStarterPackWriter(UID, pack).save(newDraft({ description: '', people: people(11, 'cat') }));

		expect(server.calls.map(({ name }) => name)).toEqual(['com.atproto.repo.applyWrites']);
		expect(packs()).toEqual(before);
	});

	it("leaves the list's own text alone when the pack's text doesn't change", async () => {
		const pack = seedPack([UID, ...people(10, 'cat')], { description: 'Cats' });
		// Made in another app, with a list that doesn't match the pack
		const list = server.records.get(pack.list)!;
		list.value = { ...list.value, name: 'Cat people (list)' };

		await createStarterPackWriter(UID, pack).save(
			newDraft({ description: 'Cats', people: people(11, 'cat') }),
		);

		expect(server.calls.map(({ name }) => name)).toEqual(['com.atproto.repo.applyWrites']);
		expect(lists()[0].value.name).toBe('Cat people (list)');
	});

	it('removes a duplicate of someone who is on the list twice', async () => {
		const pack = seedPack([UID, ...people(10, 'cat'), 'did:plc:cat0']);

		await createStarterPackWriter(UID, pack).save(newDraft({ description: '', people: people(10, 'cat') }));

		expect(members(pack.list)).toEqual(sorted([UID, ...people(10, 'cat')]));
	});
});

describe('people who opted out', () => {
	it('are marked when loading the pack, and never added again', async () => {
		const cats = people(10, 'cat');
		const pack = seedPack([UID, ...cats]);
		server.optedOut.add(`${pack.list} ${cats[2]}`);

		const loaded = await loadListPeople(UID, pack.list);
		expect(loaded.filter((person) => person.optedOut).map((person) => person.profile.did)).toEqual([cats[2]]);

		const optedOut = new Set([cats[2]]);

		// Kept on the list as long as they aren't removed
		await createStarterPackWriter(UID, pack).save(newDraft({ description: '', people: cats, optedOut }));
		expect(server.calls).toEqual([]);

		// Removed, then added back by mistake
		const writer = createStarterPackWriter(UID, pack);
		await writer.save(newDraft({ description: '', people: cats.filter((did) => did !== cats[2]), optedOut }));
		await writer.save(newDraft({ description: '', people: cats, optedOut }));

		expect(members(pack.list)).not.toContain(cats[2]);
	});
});

describe("loading a list's people", () => {
	it('goes through every page, each person once', async () => {
		const dids = people(230, 'big');
		const { list } = seedPack([...dids, dids[0]]);

		const loaded = await loadListPeople(UID, list);
		expect(loaded.map((person) => person.profile.did)).toEqual(dids);
	});
});

describe('deleting a pack', () => {
	it("removes the pack, its list and the list's items, even when tried again after failing partway", async () => {
		const pack = seedPack([UID, ...people(150, 'cat')]);
		// Someone else's list item isn't touched
		server.records.set(`at://${UID}/app.bsky.graph.listitem/3kother`, {
			cid: 'bafyother',
			value: {
				$type: 'app.bsky.graph.listitem',
				subject: 'did:plc:x',
				list: `at://${UID}/app.bsky.graph.list/other`,
			},
		});

		let failed = false;
		server.fail = {
			when: (call) => call.name === 'com.atproto.repo.applyWrites' && !failed && (failed = true),
		};

		const writer = createStarterPackWriter(UID, pack);
		await expect(writer.delete()).rejects.toThrow();
		await writer.delete();

		expect(packs()).toEqual([]);
		expect(lists()).toEqual([]);
		expect(collection('app.bsky.graph.listitem').map(({ uri }) => uri)).toEqual([
			`at://${UID}/app.bsky.graph.listitem/3kother`,
		]);
	});
});
