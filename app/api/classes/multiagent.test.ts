import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Did } from '@atcute/lexicons';

import { getAccountLabelers } from '../moderation/options';
import { parsePreferences } from '../preferences';

import { Multiagent } from './multiagent';

const BLUESKY = 'did:plc:ar7c4by46qjdydhdevvrndac';
const ALICE = 'did:plc:alicealicealicealicealic';
const BOB = 'did:plc:bobbobbobbobbobbobbobbob';
const LABELER_A = 'did:plc:labeleralabeleralabelera';
const LABELER_B = 'did:plc:labelerblabelerblabelerb';

const base64 = (value: object) => btoa(JSON.stringify(value)).replaceAll('=', '');

const createJwt = (did: Did) => {
	const exp = Math.floor(Date.now() / 1_000) + 3_600;
	return `${base64({ alg: 'none' })}.${base64({ sub: did, exp, scope: 'com.atproto.access' })}.x`;
};

const createAccount = (did: Did) => ({
	did: did,
	service: 'https://pds.test',
	session: {
		service: 'https://pds.test',
		did: did,
		handle: 'someone.test',
		accessJwt: createJwt(did),
		refreshJwt: createJwt(did),
		active: true,
	},
});

const getHeader = async (multiagent: Multiagent, did: Did, headers?: Record<string, string>) => {
	const { rpc } = await multiagent.connect(did);

	sent.length = 0;
	await rpc.get('app.bsky.feed.getTimeline', { params: {}, headers });

	expect(sent).toHaveLength(1);
	return sent[0].get('atproto-accept-labelers');
};

const sent: Headers[] = [];

beforeEach(() => {
	const stored: Record<string, string> = {
		accs: JSON.stringify({
			$version: 3,
			active: ALICE,
			accounts: [createAccount(ALICE), createAccount(BOB)],
		}),
	};

	vi.stubGlobal('window', { addEventListener: () => {} });
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => stored[key] ?? null,
		setItem: (key: string, value: string) => void (stored[key] = value),
		removeItem: (key: string) => void delete stored[key],
	});
	vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
		const request = new Request(input, init);
		sent.push(request.headers);

		const did = request.headers.get('authorization')?.includes(createAccountToken(ALICE)) ? ALICE : BOB;
		return Response.json({ did, handle: 'someone.test', active: true, feed: [] });
	});

	return () => vi.unstubAllGlobals();
});

const createAccountToken = (did: Did) => createJwt(did).split('.')[1];

describe('labelers sent with requests', () => {
	it('are the ones of the account that makes the request', async () => {
		const labelers: Record<Did, Did[]> = { [ALICE]: [LABELER_A], [BOB]: [LABELER_B, BLUESKY] };

		const multiagent = new Multiagent('accs');
		multiagent.getLabelers = (did) => {
			const items = labelers[did].map((labeler) => ({ did: labeler }));
			return getAccountLabelers(
				parsePreferences([{ $type: 'app.bsky.actor.defs#labelersPref', labelers: items }]),
			);
		};

		expect(await getHeader(multiagent, ALICE)).toBe(`${BLUESKY};redact, ${LABELER_A}`);
		expect(await getHeader(multiagent, BOB)).toBe(`${BLUESKY};redact, ${LABELER_B}`);

		// Changes apply to accounts that are already connected
		labelers[ALICE] = [LABELER_A, LABELER_B];

		expect(await getHeader(multiagent, ALICE)).toBe(`${BLUESKY};redact, ${LABELER_A}, ${LABELER_B}`);
		expect(await getHeader(multiagent, BOB)).toBe(`${BLUESKY};redact, ${LABELER_B}`);
	});

	it('only include the one from Bluesky before anything is known', async () => {
		expect(await getHeader(new Multiagent('accs'), ALICE)).toBe(`${BLUESKY};redact`);
	});

	it('can be set by the request itself', async () => {
		const header = await getHeader(new Multiagent('accs'), ALICE, { 'atproto-accept-labelers': LABELER_B });

		expect(header).toBe(LABELER_B);
	});
});

describe('a connected password account', () => {
	it('can upload videos, and says which PDS it is on', async () => {
		const agent = await new Multiagent('accs').connect(ALICE);

		expect(agent.canUploadVideo()).toBe(true);
		expect(agent.getPds()).toBe('https://pds.test');
	});
});

describe('a stored OAuth account', () => {
	const CAROL = 'did:plc:carolcarolcarolcarolcaro';
	const CHAT_SCOPE =
		'rpc?lxm=chat.bsky.convo.getLog&lxm=chat.bsky.convo.sendMessage&aud=did:web:api.bsky.chat%23bsky_chat';

	const storeAccount = (chat: boolean, scope: string) => {
		const account = { did: CAROL, handle: 'carol.test', chat, reauth: false };
		const session = {
			dpopKey: {},
			info: { sub: CAROL, aud: 'https://pds.test', server: {} },
			token: { scope, type: 'DPoP', access: 'access', refresh: 'refresh' },
		};

		localStorage.setItem(
			'accs-oauth',
			JSON.stringify({ $version: 1, active: CAROL, order: [CAROL], accounts: [account] }),
		);
		localStorage.setItem(
			`atcute-oauth:sessions:${CAROL}`,
			JSON.stringify({ value: session, expiresAt: null, revision: 1 }),
		);
	};

	beforeEach(() => {
		vi.stubGlobal('addEventListener', () => {});
		vi.stubGlobal('navigator', {
			locks: {
				request: async (_name: string, ...args: unknown[]) => {
					// Leaves out the clean up of expired sessions, which waits on a timer.
					return args.length === 1 ? await (args[0] as () => unknown)() : undefined;
				},
			},
		});
	});

	it('gets DMs back on connecting, if chat was granted but not recognized at sign-in', async () => {
		storeAccount(false, `atproto ${CHAT_SCOPE}`);

		const multiagent = new Multiagent('accs');
		await multiagent.connect(CAROL);

		expect(multiagent.accounts.find((acc) => acc.did === CAROL)).toMatchObject({ chat: true });
	});

	it.each([true, false])('has no DMs if chat was not granted (stored as %s)', async (chat) => {
		storeAccount(chat, 'atproto repo:chat.bsky.actor.declaration');

		const multiagent = new Multiagent('accs');
		await multiagent.connect(CAROL);

		expect(multiagent.accounts.find((acc) => acc.did === CAROL)).toMatchObject({ chat: false });
	});
});
