import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppBskyDraftDefs } from '@atcute/bluesky';
import type { Did } from '@atcute/lexicons';

import type { InteractionSettings } from '~/api/interaction-settings';
import { getDrafts, getDraftsKey, iterateDrafts } from '~/api/queries/get-drafts';
import { listDrafts } from '~/api/stores/drafts';

import { signal } from '~/utils/signals';

import type { ComposerDraft, SerializedPostState } from './draft-db';
import {
	DraftCopiedError,
	cleanUpDraftStorage,
	deletePostedDraft,
	deleteSyncedDraft,
	formatDraftError,
	getDeviceDrafts,
	getSavePlan,
	mergeDrafts,
	moveDraftToBluesky,
	openDeviceDraft,
	openSyncedDraft,
	saveDeviceDraft,
	saveSyncedDraft,
	updateDeviceDraft,
} from './save-draft';
import type { ComposerState, PostState } from './state';

const UID = 'did:plc:mememememememememememe';
const OTHER_UID = 'did:plc:otherotherotherotherothe';
const QUOTE = 'at://did:plc:alicealicealicealicealic/app.bsky.feed.post/3mabcabcabc2a';

type Draft = AppBskyDraftDefs.Draft;
type View = AppBskyDraftDefs.DraftView;

/** Keeps drafts like Bluesky does. The list can be frozen, as it lags behind. */
const server = vi.hoisted(() => ({
	drafts: new Map<string, any[]>(),
	frozen: undefined as Map<string, any[]> | undefined,
	calls: [] as string[],
	error: undefined as { status: number; error: string } | Error | undefined,
	count: 0,
	pageSize: 100,
}));

const local = vi.hoisted(() => ({
	media: new Map<string, any>(),
	details: new Map<string, any>(),
	device: new Map<string, any>(),
	failing: false,
	failingDetails: false,
}));

vi.mock('~/api/globals/platform', () => ({ systemLanguages: ['en'] }));
vi.mock('~/api/globals/agent', () => {
	const reply = (data: unknown) => ({ ok: true, status: 200, headers: new Headers(), data });
	const fail = () => {
		if (server.error instanceof Error) {
			throw server.error;
		}

		const { status, error } = server.error!;
		return { ok: false, status, headers: new Headers(), data: { error } };
	};

	return {
		multiagent: {
			connect: async (uid: string) => ({
				rpc: {
					get: async (name: string, { params }: any) => {
						server.calls.push(name);

						const drafts = (server.frozen ?? server.drafts).get(uid) ?? [];
						const start = +(params.cursor ?? 0);
						const end = start + Math.min(params.limit, server.pageSize);

						// The end of the list can be an empty cursor
						return reply({
							cursor: end < drafts.length ? `${end}` : '',
							drafts: structuredClone(drafts.slice(start, end)),
						});
					},
					post: async (name: string, { input }: any) => {
						server.calls.push(name);

						if (server.error) {
							return fail();
						}

						const drafts = server.drafts.get(uid) ?? [];
						const id = input.id ?? input.draft.id ?? `draft${server.count++}`;
						const existing = drafts.find((view) => view.id === id);
						const rest = drafts.filter((view) => view.id !== id);
						const now = new Date().toISOString();

						if (name === 'app.bsky.draft.createDraft') {
							rest.unshift({ id, draft: input.draft, createdAt: now, updatedAt: now });
						} else if (name === 'app.bsky.draft.updateDraft' && existing) {
							rest.unshift({ ...existing, draft: input.draft.draft, updatedAt: now });
						}

						server.drafts.set(uid, rest);
						return reply(name === 'app.bsky.draft.createDraft' ? { id } : null);
					},
				},
			}),
		},
	};
});
vi.mock('./synced-draft-db', () => ({
	getDeviceId: async () => 'this-device',
	getMedia: async (paths: string[]) => {
		return new Map(
			paths.filter((path) => local.media.has(path)).map((path) => [path, local.media.get(path)]),
		);
	},
	putMedia: async (uid: string, media: Map<string, any>) => {
		if (local.failing) {
			throw new DOMException('full', 'QuotaExceededError');
		}

		const added = [...media.keys()].filter((path) => !local.media.has(path));
		for (const path of added) {
			local.media.set(path, { uid, savedAt: Date.now(), ...media.get(path) });
		}

		return added;
	},
	deleteMedia: async (paths: string[]) => paths.forEach((path) => local.media.delete(path)),
	getDetails: async (uid: string, id: string) => local.details.get(`${uid}/${id}`),
	putDetails: async (uid: string, id: string, details: any) => {
		if (local.failingDetails) {
			throw new DOMException('full', 'QuotaExceededError');
		}

		local.details.set(`${uid}/${id}`, { uid, id, savedAt: Date.now(), ...details });
	},
	deleteDetails: async (uid: string, ids: string[]) =>
		ids.forEach((id) => local.details.delete(`${uid}/${id}`)),
	getStored: async (uid: string) => ({
		media: [...local.media]
			.filter(([, x]) => x.uid === uid)
			.map(([path, x]) => ({ path, savedAt: x.savedAt })),
		details: [...local.details.values()].filter((x) => x.uid === uid),
	}),
}));
vi.mock('./draft-db', () => ({
	getDraftDb: async () => ({
		get: async (_store: string, id: string) => local.device.get(id),
		getAll: async () => [...local.device.values()],
		add: async (_store: string, draft: any, id: string) => void local.device.set(id, draft),
		put: async (_store: string, draft: any, id: string) => void local.device.set(id, draft),
		delete: async (_store: string, id: string) => void local.device.delete(id),
	}),
}));

const SETTINGS: InteractionSettings = { gate: { type: 'f' }, quotesDisabled: true };

const context = {
	resolveSettings: async () => SETTINGS,
	resolveCid: async () => 'bafyreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku',
	defaultLanguages: ['en'],
};

const createPost = (post: Partial<PostState> = {}): PostState => ({
	text: 'hello',
	external: undefined,
	gif: undefined,
	video: undefined,
	record: undefined,
	images: [],
	tags: [],
	labels: [],
	languages: ['en'],
	missing: [],
	extra: undefined,
	_parsed: null,
	...post,
});

const createState = (state: Partial<ComposerState> = {}): ComposerState => ({
	author: UID,
	draft: undefined,
	reply: undefined,
	posts: [createPost()],
	gate: undefined,
	quotesDisabled: undefined,
	...state,
});

const createImage = (name = 'cat') => ({
	blob: new Blob([name]),
	ratio: { width: 1, height: 1 },
	alt: signal(''),
});

const createDeviceDraft = (draft: Partial<ComposerDraft> = {}, text = 'old'): ComposerDraft => {
	const { external, record, tags, labels, languages } = createPost();
	const post: SerializedPostState = { text, external, record, images: [], tags, labels, languages };

	const value: ComposerDraft = {
		id: 'device0',
		title: 'My draft',
		createdAt: 1,
		author: UID,
		state: { reply: undefined, posts: [post], gate: { type: 'e' } },
		...draft,
	};

	local.device.set(value.id, value);
	return value;
};

const getViews = (uid: Did = UID): View[] => server.drafts.get(uid) ?? [];
const getWrites = () => server.calls.filter((name) => name !== 'app.bsky.draft.getDrafts');

/** Saves a new draft, and opens it from the list. */
const saveAndOpen = async (state = createState()) => {
	await saveSyncedDraft(state, context);
	server.calls = [];

	return openSyncedDraft(UID, getViews()[0], context);
};

const changeElsewhere = (change: (draft: Draft) => Draft) => {
	const [view] = getViews();
	server.drafts.set(UID, [{ ...view, draft: change(view.draft) }]);
};

const DAY = 24 * 60 * 60 * 1000;
let now = Date.UTC(2026, 11, 17);

beforeEach(() => {
	server.drafts.clear();
	server.frozen = undefined;
	server.calls = [];
	server.error = undefined;
	server.pageSize = 100;
	local.media.clear();
	local.details.clear();
	local.device.clear();
	local.failing = false;
	local.failingDetails = false;

	// Our own changes are remembered for a while, every test starts long after the last one
	vi.useFakeTimers({ shouldAdvanceTime: true, now: (now += 10 * DAY) });

	return () => vi.useRealTimers();
});

describe('saving to Bluesky', () => {
	it("creates a draft for the composer's account, with the settings that would apply", async () => {
		const result = await saveSyncedDraft(createState(), context);

		expect(result).toMatchObject({
			type: 'saved',
			draft: { type: 'synced', author: UID, id: getViews()[0].id },
		});
		expect(getWrites()).toEqual(['app.bsky.draft.createDraft']);
		expect(getViews()[0].draft).toMatchObject({
			posts: [{ text: 'hello' }],
			threadgateAllow: [{ $type: 'app.bsky.feed.threadgate#followingRule' }],
			postgateEmbeddingRules: [{ $type: 'app.bsky.feed.postgate#disableRule' }],
		});
		expect(getViews(OTHER_UID)).toEqual([]);
	});

	it('updates the draft that is open, and keeps fields this app has no use for', async () => {
		await saveSyncedDraft(createState(), context);
		changeElsewhere((draft) => ({ ...draft, posts: [{ ...draft.posts[0], topic: 'cats' } as any] }));
		const [{ id }] = getViews();

		const opened = await openSyncedDraft(UID, getViews()[0], context);
		opened.posts[0].text = 'changed';
		server.calls = [];
		await saveSyncedDraft(opened, context);

		expect(getWrites()).toEqual(['app.bsky.draft.updateDraft']);
		expect(getViews()).toMatchObject([{ id, draft: { posts: [{ text: 'changed', topic: 'cats' }] } }]);
	});

	it('creates another draft after switching to another account', async () => {
		const state = await saveAndOpen(createState({ posts: [createPost({ images: [createImage()] })] }));
		state.author = OTHER_UID;
		await saveSyncedDraft(state, context);

		expect(getViews()).toHaveLength(1);
		expect(getViews(OTHER_UID)).toHaveLength(1);
		// Either can be deleted without the other losing its image
		expect(local.media.size).toBe(2);
	});

	it('finds an open draft past the first page', async () => {
		const state = await saveAndOpen();
		server.pageSize = 2;
		const others = [0, 1, 2, 3].map((idx) => ({ ...getViews()[0], id: `other${idx}` }));
		server.drafts.set(UID, [...others, ...getViews()]);
		server.calls = [];

		await saveSyncedDraft(state, context);
		expect(getWrites()).toEqual(['app.bsky.draft.updateDraft']);
	});

	it("doesn't overwrite a draft that was changed elsewhere without asking", async () => {
		const state = await saveAndOpen();
		changeElsewhere((draft) => ({ ...draft, posts: [{ text: 'from my phone' }] }));
		state.posts[0].text = 'from here';

		expect(await saveSyncedDraft(state, context)).toEqual({ type: 'conflict' });
		expect(getWrites()).toEqual([]);

		await saveSyncedDraft(state, context, 'create');
		expect(getViews().map((view) => view.draft.posts[0].text)).toEqual(['from here', 'from my phone']);

		await saveSyncedDraft(state, context, 'overwrite');
		expect(getViews().map((view) => view.draft.posts[0].text)).toEqual(['from here', 'from here']);
	});

	it('saves a draft that was deleted elsewhere as a new one', async () => {
		const state = await saveAndOpen();
		const id = getViews()[0].id;
		server.drafts.set(UID, []);
		vi.setSystemTime(Date.now() + DAY);

		expect(await saveSyncedDraft(state, context)).toMatchObject({ type: 'saved' });
		expect(getViews()).toHaveLength(1);
		expect(getViews()[0].id).not.toBe(id);
	});

	it("isn't fooled by the list when it still has what was there before our own save", async () => {
		const state = await saveAndOpen();
		server.frozen = new Map([[UID, structuredClone(getViews())]]);

		state.posts[0].text = 'second';
		const second = await saveSyncedDraft(state, context);
		expect(second.type).toBe('saved');

		const page = await getDrafts({ queryKey: getDraftsKey(UID), pageParam: undefined } as any);
		const [view] = listDrafts(UID, [page]);
		expect(view.draft.posts[0].text).toBe('second');

		const reopened = await openSyncedDraft(UID, view, context);
		reopened.posts[0].text = 'third';
		expect((await saveSyncedDraft(reopened, context)).type).toBe('saved');
		expect(getViews().map((view) => view.draft.posts[0].text)).toEqual(['third']);
	});

	it('waits for the list when it lacks a draft that was only just saved', async () => {
		const state = await saveAndOpen();
		server.frozen = new Map();

		const saving = saveSyncedDraft(state, context);
		await vi.advanceTimersByTimeAsync(1_500);
		server.frozen = undefined;
		await vi.advanceTimersByTimeAsync(1_000);
		await saving;

		expect(getWrites()).toEqual(['app.bsky.draft.updateDraft']);
	});

	it('says so when the list never gets a draft that was only just saved, instead of making another', async () => {
		const state = await saveAndOpen();
		server.frozen = new Map();

		const saving = saveSyncedDraft(state, context).catch((err) => err);
		await vi.advanceTimersByTimeAsync(10_000);

		expect(formatDraftError(await saving)).toMatch(/^Bluesky is still .* try again in a minute/);
		expect(getWrites()).toEqual([]);
	});

	it('tells when the hidden tags and languages could not be kept', async () => {
		local.failingDetails = true;

		expect(await saveSyncedDraft(createState(), context)).toMatchObject({ type: 'saved', remembered: false });
		expect(getViews()).toHaveLength(1);

		local.failingDetails = false;
		expect(await saveSyncedDraft(createState(), context)).toMatchObject({ remembered: true });
	});

	it('keeps new media after a server error, as the draft might have been saved', async () => {
		const state = createState({ posts: [createPost({ images: [createImage()] })] });
		server.error = { status: 502, error: 'UpstreamFailure' };

		await expect(saveSyncedDraft(state, context)).rejects.toThrow();
		expect(local.media.size).toBe(1);
	});

	it('removes media that is no longer in the draft, only once it was saved', async () => {
		const state = await saveAndOpen(
			createState({ posts: [createPost({ images: [createImage('cat'), createImage('dog')] })] }),
		);
		const [cat, dog] = local.media.keys();
		state.posts[0].images.splice(0, 1);

		server.error = { status: 500, error: 'InternalServerError' };
		await expect(saveSyncedDraft(state, context)).rejects.toThrow();
		expect([...local.media.keys()]).toEqual([cat, dog]);

		server.error = undefined;
		await saveSyncedDraft(state, context);
		expect([...local.media.keys()]).toEqual([dog]);
	});

	it('fails before anything is sent if the media or a quote is unavailable', async () => {
		const withImage = createState({ posts: [createPost({ images: [createImage()] })] });
		local.failing = true;
		await expect(saveSyncedDraft(withImage, context)).rejects.toThrow();

		const withQuote = createState({ posts: [createPost({ record: QUOTE })] });
		const resolveCid = () => Promise.reject(new Error('not found'));
		await expect(saveSyncedDraft(withQuote, { ...context, resolveCid })).rejects.toThrow();

		const tooLong = createState({ posts: [createPost({ text: 'a'.repeat(1001) })] });
		await expect(saveSyncedDraft(tooLong, context)).rejects.toThrow(/1,000 characters/);

		expect(getWrites()).toEqual([]);
	});

	it('says why Bluesky refused, and keeps neither the media nor changes to the composer', async () => {
		const state = createState({ posts: [createPost({ images: [createImage()] })] });
		server.error = { status: 400, error: 'DraftLimitReached' };

		const err = await saveSyncedDraft(state, context).catch((err) => err);
		expect(formatDraftError(err)).toMatch(/as many drafts/);
		expect(state.draft).toBeUndefined();
		expect(state.posts[0].images).toHaveLength(1);
		expect(local.media.size).toBe(0);

		server.error = new TypeError('Failed to fetch');
		const offline = await saveSyncedDraft(state, context).catch((err) => err);
		expect(formatDraftError(offline)).toMatch(/connection/);
	});
});

describe('where a draft is saved', () => {
	const synced = { type: 'synced', id: 'a', author: UID, draft: { posts: [] }, paths: new Map() } as const;
	const device = { type: 'device', id: 'b', author: UID } as const;

	it.each([
		['a new post', {}, 'synced', undefined],
		['a synced draft', { draft: synced }, 'synced', synced],
		['a synced draft, for another account', { draft: synced, author: OTHER_UID }, 'synced', undefined],
		['a reply', { reply: QUOTE }, 'device', undefined],
		['a synced draft that became a reply', { draft: synced, reply: QUOTE }, 'device', undefined],
		['a device draft', { draft: device }, 'device', device],
		['a device draft, for another account', { draft: device, author: OTHER_UID }, 'device', undefined],
		[
			'a device draft without an account',
			{ draft: { ...device, author: undefined } },
			'device',
			{ ...device, author: undefined },
		],
		['a post without an account', { author: undefined }, 'device', undefined],
	] as [string, Partial<ComposerState>, string, unknown][])('%s', (_name, state, type, existing) => {
		expect(getSavePlan(createState(state))).toEqual({ type, existing });
	});

	it('never sends a reply to Bluesky', async () => {
		const state = createState({ reply: QUOTE });

		await expect(saveSyncedDraft(state, context)).rejects.toThrow();
		const saved = await saveDeviceDraft(state, 'My reply');

		expect(server.calls).toEqual([]);
		expect(local.device.get(saved.id)).toMatchObject({
			title: 'My reply',
			author: UID,
			state: { reply: QUOTE },
		});
	});
});

describe('device drafts', () => {
	it('open with everything they have, and stay until they are posted', async () => {
		const draft = createDeviceDraft();
		draft.state.reply = QUOTE;
		draft.state.posts[0].tags = ['cats'];
		draft.state.posts[0].images = [{ blob: new Blob(['cat']), ratio: { width: 1, height: 1 }, alt: 'A cat' }];

		const state = openDeviceDraft(draft, UID, 'e');
		expect(state).toMatchObject({
			author: UID,
			reply: QUOTE,
			gate: undefined,
			draft: { type: 'device', id: draft.id },
		});
		expect(state.posts[0]).toMatchObject({ text: 'old', tags: ['cats'], missing: [] });
		expect(state.posts[0].images[0].alt.value).toBe('A cat');

		state.posts[0].text = 'new';
		await updateDeviceDraft(draft.id, state);
		expect(local.device.get(draft.id)).toMatchObject({
			title: 'My draft',
			state: { posts: [{ text: 'new' }] },
		});

		await deletePostedDraft(state.draft!, UID);
		expect(local.device.size).toBe(0);
		expect(server.calls).toEqual([]);
	});

	it("open with the composer's account if they have none", async () => {
		const state = openDeviceDraft(createDeviceDraft({ author: undefined }), OTHER_UID, 'e');
		expect(state.author).toBe(OTHER_UID);

		await deletePostedDraft(state.draft!, OTHER_UID);
		expect(local.device.size).toBe(0);
	});

	it('are listed for their account, or every account if they have none', async () => {
		createDeviceDraft({ id: 'mine' });
		createDeviceDraft({ id: 'theirs', author: OTHER_UID });
		createDeviceDraft({ id: 'nobodys', author: undefined });

		expect((await getDeviceDrafts(UID)).map((draft) => draft.id).sort()).toEqual(['mine', 'nobodys']);
		expect((await getDeviceDrafts(undefined)).map((draft) => draft.id)).toEqual(['nobodys']);
	});

	it('keep track of media that is on another device', async () => {
		await saveSyncedDraft(createState({ posts: [createPost({ images: [createImage()] })] }), context);
		changeElsewhere((draft) => ({ ...draft, deviceId: 'phone', deviceName: 'iPhone' }));
		local.media.clear();

		const state = await openSyncedDraft(UID, getViews()[0], context);
		const saved = await saveDeviceDraft(state, 'Copy');
		expect(openDeviceDraft(structuredClone(saved), UID, 'e').posts[0].missing).toEqual(
			state.posts[0].missing,
		);
	});
});

describe('moving a device draft to Bluesky', () => {
	it('removes it from this device after it was saved', async () => {
		const draft = createDeviceDraft();
		const moved = await moveDraftToBluesky(draft, OTHER_UID, 'm', context);

		expect(moved).toMatchObject({ type: 'synced', author: UID });
		expect(getViews()).toMatchObject([{ draft: { posts: [{ text: 'old' }] } }]);
		expect(local.device.size).toBe(0);
	});

	it("uses the composer's account if it has none", async () => {
		await moveDraftToBluesky(createDeviceDraft({ author: undefined }), OTHER_UID, 'm', context);
		expect(getViews(OTHER_UID)).toHaveLength(1);
	});

	it('keeps it when its hidden tags and languages could not be stored', async () => {
		const draft = createDeviceDraft();
		local.failingDetails = true;

		const err = await moveDraftToBluesky(draft, UID, 'm', context).catch((err) => err);
		expect(err).toBeInstanceOf(DraftCopiedError);
		expect(formatDraftError(err)).toMatch(/still on this device/);
		expect(local.device.has(draft.id)).toBe(true);
	});

	it('leaves it alone when that fails', async () => {
		const draft = createDeviceDraft();
		const before = structuredClone(draft);
		server.error = { status: 400, error: 'DraftLimitReached' };

		await expect(moveDraftToBluesky(draft, UID, 'm', context)).rejects.toThrow();
		expect([...local.device.values()]).toEqual([before]);
	});
});

describe('after posting', () => {
	it('deletes the draft, with its media and details', async () => {
		const state = await saveAndOpen(createState({ posts: [createPost({ images: [createImage()] })] }));
		await deletePostedDraft(state.draft!, UID);

		expect(getWrites()).toEqual(['app.bsky.draft.deleteDraft']);
		expect(getViews()).toEqual([]);
		expect(local.media.size + local.details.size).toBe(0);
	});

	it('leaves the draft of another account alone', async () => {
		const state = await saveAndOpen();
		await deletePostedDraft(state.draft!, OTHER_UID);

		expect(getViews()).toHaveLength(1);
	});

	it('keeps the media if the draft is still there', async () => {
		const state = await saveAndOpen(createState({ posts: [createPost({ images: [createImage()] })] }));
		server.error = { status: 500, error: 'InternalServerError' };

		await expect(deletePostedDraft(state.draft!, UID)).rejects.toThrow();
		expect(local.media.size).toBe(1);
	});
});

describe('the list of drafts', () => {
	const load = async (cursor?: string) => {
		return getDrafts({ queryKey: getDraftsKey(UID), pageParam: cursor } as any);
	};

	it('stops at an empty cursor', async () => {
		server.pageSize = 2;
		for (let idx = 0; idx < 3; idx++) {
			await saveSyncedDraft(createState(), context);
		}

		const first = await load();
		const second = await load(first.cursor);

		expect([first.drafts.length, second.drafts.length]).toEqual([2, 1]);
		expect(second.cursor).toBeUndefined();
		expect(await Array.fromAsync(iterateDrafts(UID))).toHaveLength(3);
	});

	it('has our own changes before the server lists them', async () => {
		await saveSyncedDraft(createState(), context);
		const page = await load();
		server.frozen = structuredClone(server.drafts);

		await saveSyncedDraft(createState({ posts: [createPost({ text: 'new' })] }), context);
		await deleteSyncedDraft(UID, page.drafts[0].id, page.drafts[0].draft);

		for (const pages of [[page], [await load()]]) {
			expect(listDrafts(UID, pages).map((view) => view.draft.posts[0].text)).toEqual(['new']);
		}
		expect(listDrafts(OTHER_UID, [])).toEqual([]);
	});

	it('has what was changed elsewhere after our own save', async () => {
		await saveSyncedDraft(createState(), context);
		changeElsewhere((draft) => ({ ...draft, posts: [{ text: 'from my phone' }] }));

		expect(listDrafts(UID, [await load()]).map((view) => view.draft.posts[0].text)).toEqual([
			'from my phone',
		]);
	});

	it('sorts device drafts in, but holds back ones that older synced drafts could come before', () => {
		const synced = [30, 20].map(
			(time) => ({ id: `s${time}`, updatedAt: new Date(time).toISOString() }) as View,
		);
		const device = [10, 40, 25].map((time) => ({ id: `d${time}`, createdAt: time }) as ComposerDraft);

		const getIds = (hasMore: boolean) => mergeDrafts(synced, device, hasMore).map((draft) => draft.id);
		expect(getIds(false)).toEqual(['d40', 's30', 'd25', 's20', 'd10']);
		expect(getIds(true)).toEqual(['d40', 's30', 'd25', 's20']);
	});
});

describe('cleaning up', () => {
	it('removes what drafts deleted elsewhere left behind, except from a recent save', async () => {
		const image = () => createState({ posts: [createPost({ images: [createImage()] })] });
		await saveSyncedDraft(image(), context);
		await saveSyncedDraft(image(), context);
		const [kept] = getViews();
		server.drafts.set(UID, [kept]);

		await cleanUpDraftStorage(UID, getViews());
		expect([local.media.size, local.details.size]).toEqual([2, 2]);

		vi.setSystemTime(Date.now() + 2 * DAY);
		await cleanUpDraftStorage(OTHER_UID, []);
		expect(local.media.size).toBe(2);

		await cleanUpDraftStorage(UID, getViews());
		expect([...local.media.keys()]).toEqual([kept.draft.posts[0].embedGallery!.items[0].localRef.path]);
		expect([...local.details.values()].map((x) => x.id)).toEqual([kept.id]);
	});

	it('checks again before removing anything, as drafts can move between pages', async () => {
		await saveSyncedDraft(createState({ posts: [createPost({ images: [createImage()] })] }), context);
		vi.setSystemTime(Date.now() + 2 * DAY);

		await cleanUpDraftStorage(UID, []);
		expect([local.media.size, local.details.size]).toEqual([1, 1]);
	});
});

describe('hidden tags', () => {
	it('come back in this browser', async () => {
		const state = await saveAndOpen(
			createState({ posts: [createPost({ tags: ['cats'], languages: ['de'] })] }),
		);
		expect(state.posts[0]).toMatchObject({ tags: ['cats'], languages: ['de'] });

		changeElsewhere((draft) => ({ ...draft, posts: [{ text: 'other' }] }));
		const changed = await openSyncedDraft(UID, getViews()[0], context);
		expect(changed.posts[0].tags).toEqual([]);
	});
});
