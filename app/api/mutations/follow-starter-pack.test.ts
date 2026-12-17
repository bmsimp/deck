import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppBskyActorDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import { getCachedProfile } from '../stores/profiles';

import { updateProfileFollow } from './follow-profile';
import { createStarterPackFollower } from './follow-starter-pack';

const UID = 'did:plc:mememememememememememe';
const LIST = 'at://did:plc:creator/app.bsky.graph.list/people';
const PACK = {
	uri: 'at://did:plc:creator/app.bsky.graph.starterpack/pack',
	cid: 'bafypack',
	list: LIST,
} as const;

type Member = Pick<AppBskyActorDefs.ProfileView, 'did' | 'handle' | 'viewer'>;

interface Write {
	$type: string;
	collection: string;
	rkey: string;
	value: { subject: Did; via?: unknown };
}

/** Pages like Bluesky does, and keeps the follows it's told to create */
const server = vi.hoisted(() => ({
	members: [] as Member[],
	writes: [] as { repo: string; writes: Write[] }[],
	/** Which call to `applyWrites` fails, counted from 1 */
	failingWrite: 0,
	/** Whether new follows show up in what it returns */
	indexing: true,
	headers: new Headers(),
}));

vi.mock('../globals/agent', () => ({
	multiagent: {
		connect: async () => ({
			rpc: {
				get: async (
					name: string,
					{ params }: { params: { list: string; limit: number; cursor?: string } },
				) => {
					expect(name).toBe('app.bsky.graph.getList');
					expect(params.list).toBe(LIST);
					expect(params.limit).toBeLessThanOrEqual(100);

					const start = Number(params.cursor ?? 0);
					const end = start + params.limit;

					return {
						ok: true,
						status: 200,
						headers: new Headers(),
						data: {
							cursor: end < server.members.length ? `${end}` : undefined,
							items: server.members.slice(start, end).map((subject) => ({
								uri: `${LIST}/${subject.did}`,
								subject,
							})),
						},
					};
				},
				post: async (name: string, { input }: { input: { repo: string; writes: Write[] } }) => {
					if (name === 'com.atproto.repo.deleteRecord') {
						return { ok: true, status: 200, headers: new Headers(), data: {} };
					}

					expect(name).toBe('com.atproto.repo.applyWrites');
					server.writes.push(input);

					if (server.writes.length === server.failingWrite) {
						return { ok: false, status: 500, headers: new Headers(), data: { error: 'InternalServerError' } };
					}

					if (server.indexing) {
						for (const { value, collection, rkey } of input.writes) {
							const member = server.members.find(({ did }) => did === value.subject)!;
							member.viewer = { following: `at://${input.repo as Did}/${collection as 'a.b.c'}/${rkey}` };
						}
					}

					return { ok: true, status: 200, headers: server.headers, data: {} };
				},
			},
		}),
	},
}));

let count = 0;
const createMember = (viewer?: AppBskyActorDefs.ViewerState): Member => {
	const id = count++;
	return { did: `did:plc:member${id}`, handle: `member${id}.test`, viewer };
};
const createMembers = (length: number) => Array.from({ length }, () => createMember());

const dids = (people: { did: Did }[]) => people.map((person) => person.did);
const written = () => server.writes.map(({ writes }) => writes.map(({ value }) => value.subject));

beforeEach(() => {
	server.members = [];
	server.writes = [];
	server.failingWrite = 0;
	server.indexing = true;
	server.headers = new Headers();
});

describe('who gets followed', () => {
	it('leaves out the account itself and anyone it follows, mutes or is blocked from', async () => {
		const block = `at://${UID}/app.bsky.graph.block/1` as const;
		const list = {
			uri: LIST,
			cid: 'bafylist',
			name: 'List',
			purpose: 'app.bsky.graph.defs#modlist',
		} as const;

		const stranger = createMember();
		const follower = createMember({ followedBy: 'at://did:plc:a/app.bsky.graph.follow/1', muted: false });

		server.members = [
			{ did: UID, handle: 'me.test' },
			createMember({ following: `at://${UID}/app.bsky.graph.follow/1` }),
			createMember({ muted: true }),
			createMember({ muted: true, mutedByList: list }),
			createMember({ mutedByList: list }),
			createMember({ blocking: block }),
			createMember({ blockingByList: list }),
			createMember({ blockedBy: true }),
			stranger,
			follower,
		];

		const people = await createStarterPackFollower(UID, PACK).load();

		expect(dids(people)).toEqual([stranger.did, follower.did]);
		expect(server.writes).toEqual([]);
	});

	it('covers every page of a pack with more than 100 people, each of them once', async () => {
		server.members = createMembers(230);
		server.members.push(server.members[0]);

		const people = await createStarterPackFollower(UID, PACK).load();

		expect(people).toHaveLength(230);
		expect(dids(people)).toEqual(dids(server.members.slice(0, 230)));
	});
});

describe('following them', () => {
	it('follows everyone through the pack, and shows it right away', async () => {
		server.members = createMembers(120);
		const progress: number[] = [];

		const follower = createStarterPackFollower(UID, PACK);
		const people = await follower.load();
		await follower.follow(people, (followed) => progress.push(followed));

		expect(written().flat()).toEqual(dids(server.members));
		expect(server.writes[0].repo).toBe(UID);
		expect(server.writes[0].writes[0]).toEqual({
			$type: 'com.atproto.repo.applyWrites#create',
			collection: 'app.bsky.graph.follow',
			rkey: expect.any(String),
			value: {
				$type: 'app.bsky.graph.follow',
				createdAt: expect.any(String),
				subject: server.members[0].did,
				via: { uri: PACK.uri, cid: PACK.cid },
			},
		});

		// Unfollowing someone afterwards needs the actual record
		for (const { rkey, value } of server.writes.flatMap(({ writes }) => writes)) {
			const profile = getCachedProfile(UID, value.subject)!;
			expect(profile.viewer.following.value).toBe(`at://${UID}/app.bsky.graph.follow/${rkey}`);
		}

		expect(progress.at(-1)).toBe(120);
		expect(progress).toEqual([...progress].sort((a, b) => a - b));
		expect(progress.length).toBeGreaterThan(1);
	});

	it.each([
		['once Bluesky has caught up', true],
		['before Bluesky has caught up', false],
	])('follows only the rest when run again after failing partway, %s', async (_when, indexing) => {
		server.members = createMembers(120);
		server.failingWrite = 2;
		server.indexing = indexing;

		let followed = 0;
		const onProgress = (count: number) => (followed = count);

		const follower = createStarterPackFollower(UID, PACK);
		const people = await follower.load();
		await expect(follower.follow(people, onProgress)).rejects.toThrow();

		const first = written()[0];
		expect(followed).toBe(first.length);
		expect(followed).toBeLessThan(120);

		const isFollowing = (did: Did) => !!getCachedProfile(UID, did)!.viewer.following.value;
		expect(dids(people).filter(isFollowing)).toEqual(first);

		server.writes = [];
		server.failingWrite = 0;

		const rest = await follower.load();
		expect(dids(rest)).toEqual(dids(people).slice(first.length));
		expect(dids(people).filter(isFollowing)).toEqual(first);

		await follower.follow(rest, onProgress);
		expect(written().flat()).toEqual(dids(rest));
		expect(dids(people).every(isFollowing)).toBe(true);
	});

	describe('opened again before Bluesky has caught up', () => {
		const followAll = async () => {
			const follower = createStarterPackFollower(UID, PACK);
			const people = await follower.load();
			await follower.follow(people);
			return people;
		};

		beforeEach(() => {
			server.members = createMembers(3);
			server.indexing = false;
		});

		it('still knows who was followed', async () => {
			const people = await followAll();

			expect(await createStarterPackFollower(UID, PACK).load()).toEqual([]);
			expect(people.every((profile) => !!profile.viewer.following.value)).toBe(true);
		});

		it('includes someone who was unfollowed in the meantime', async () => {
			const people = await followAll();
			await updateProfileFollow(people[1], false);

			expect(dids(await createStarterPackFollower(UID, PACK).load())).toEqual([people[1].did]);
		});

		it('goes by what Bluesky says after a while', async () => {
			vi.useFakeTimers();

			try {
				const people = await followAll();
				vi.advanceTimersByTime(5 * 60_000);

				expect(dids(await createStarterPackFollower(UID, PACK).load())).toEqual(dids(people));
			} finally {
				vi.useRealTimers();
			}
		});
	});

	it('leaves out anyone who was followed some other way since', async () => {
		server.members = createMembers(3);

		const follower = createStarterPackFollower(UID, PACK);
		const people = await follower.load();
		people[1].viewer.following.value = `at://${UID}/app.bsky.graph.follow/1`;

		expect(await follower.follow(people)).toBe(2);
		expect(written()).toEqual([[people[0].did, people[2].did]]);
	});

	it('waits for the rate limit between writes, but not after the last one', async () => {
		vi.useFakeTimers();

		try {
			server.members = createMembers(60);
			server.headers = new Headers({
				'ratelimit-remaining': '10',
				'ratelimit-reset': `${Math.floor(Date.now() / 1_000) + 60}`,
			});

			const follower = createStarterPackFollower(UID, PACK);
			const people = await follower.load();

			let done = false;
			const promise = follower.follow(people).then(() => (done = true));

			await vi.advanceTimersByTimeAsync(50_000);
			expect(server.writes).toHaveLength(1);

			await vi.advanceTimersByTimeAsync(20_000);
			expect(server.writes).toHaveLength(2);
			expect(done).toBe(true);

			await promise;
		} finally {
			vi.useRealTimers();
		}
	});
});
