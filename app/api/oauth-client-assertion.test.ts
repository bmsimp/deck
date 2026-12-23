import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Did } from '@atcute/lexicons';

import worker from '../worker/index';

// The live site's client, which asks the Worker for a client assertion with
// every request to the authorization server. The Worker here is the real one,
// with a key made for the tests; the servers are fakes.

const APP = 'https://deck.rhinoautomator.com';
const CLIENT_ID = `${APP}/oauth-client-metadata.json`;
const ASSERTION_URL = `${APP}/oauth/client-assertion`;
/** The same build, on the domain the app is moving to */
const NEW_APP = 'https://atmosdeck.app';
const PDS = 'https://pds.test';
const ISSUER = 'https://auth.test';
const CAROL: Did = 'did:plc:carolcarolcarolcarolcaro';

const ES256 = { name: 'ECDSA', namedCurve: 'P-256' } as const;

const generateJwk = async () => {
	const pair = await crypto.subtle.generateKey(ES256, true, ['sign', 'verify']);
	const { kty, crv, x, y, d } = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as Record<
		string,
		string
	>;
	return { kty, crv, x, y, d };
};

const decode = (segment: string) => JSON.parse(atob(segment.replaceAll('-', '+').replaceAll('_', '/')));

const thumbprint = async ({ crv, kty, x, y }: Record<string, string>) => {
	const data = new TextEncoder().encode(JSON.stringify({ crv, kty, x, y }));
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
	return btoa(String.fromCharCode(...digest))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replaceAll('=', '');
};

interface SentRequest {
	url: string;
	dpop: string | null;
	body: URLSearchParams;
}

/** Requests to the authorization server. */
let sent: SentRequest[];
/** Requests to the Worker for an assertion. */
let assertionRequests: number;
let workerEnv: { OAUTH_PRIVATE_KEY?: string };
/** The browser's redirect to the authorization page. */
let assign: Mock<(url: URL) => void>;

const sentTo = (endpoint: string) => sent.filter((req) => req.url === `${ISSUER}/oauth/${endpoint}`);

/**
 * Waits until the sign-in redirects, so it doesn't outlive the test. The redirect comes after the
 * request for an assertion and a 200 ms pause, hence more time than the default second.
 */
const waitForRedirect = () => vi.waitFor(() => expect(assign).toHaveBeenCalledOnce(), { timeout: 3000 });

const serverMetadata = {
	issuer: ISSUER,
	authorization_endpoint: `${ISSUER}/oauth/authorize`,
	token_endpoint: `${ISSUER}/oauth/token`,
	pushed_authorization_request_endpoint: `${ISSUER}/oauth/par`,
	revocation_endpoint: `${ISSUER}/oauth/revoke`,
	client_id_metadata_document_supported: true,
	response_types_supported: ['code'],
	dpop_signing_alg_values_supported: ['ES256'],
};

const handle = async (request: Request): Promise<Response> => {
	const url = new URL(request.url);

	if (url.href === ASSERTION_URL || url.href === `${NEW_APP}/oauth/client-assertion`) {
		assertionRequests++;

		// The browser adds the page's origin to a POST.
		const headers = new Headers(request.headers);
		headers.set('origin', url.origin);
		return worker.fetch(new Request(request, { headers }), workerEnv);
	}

	if (url.href === `${APP}/oauth/jwks.json`) {
		return worker.fetch(request, workerEnv);
	}

	if (url.href === `${PDS}/.well-known/oauth-protected-resource`) {
		return Response.json({ resource: PDS, authorization_servers: [ISSUER] });
	}

	if (url.href === `${ISSUER}/.well-known/oauth-authorization-server`) {
		return Response.json(serverMetadata);
	}

	if (url.origin === ISSUER) {
		sent.push({
			url: url.href,
			dpop: request.headers.get('dpop'),
			body: new URLSearchParams(await request.text()),
		});

		if (url.pathname === '/oauth/par') {
			return Response.json(
				{ request_uri: 'urn:ietf:params:oauth:request_uri:x', expires_in: 60 },
				{ status: 201 },
			);
		}

		if (url.pathname === '/oauth/revoke') {
			return Response.json({});
		}

		return Response.json({ error: 'invalid_request' }, { status: 400 });
	}

	if (url.origin === PDS) {
		// The access token has expired.
		return Response.json(
			{ error: 'InvalidToken' },
			{ status: 401, headers: { 'www-authenticate': 'DPoP error="invalid_token"' } },
		);
	}

	return new Response(null, { status: 404 });
};

const stubBrowser = () => {
	const stored: Record<string, string> = {};

	assign = vi.fn();
	vi.stubGlobal('window', { addEventListener: () => {}, location: { assign } });
	vi.stubGlobal('addEventListener', () => {});
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => stored[key] ?? null,
		setItem: (key: string, value: string) => void (stored[key] = value),
		removeItem: (key: string) => void delete stored[key],
		key: (index: number) => Object.keys(stored)[index] ?? null,
		get length() {
			return Object.keys(stored).length;
		},
	});
	vi.stubGlobal('navigator', {
		locks: {
			request: async (_name: string, ...args: unknown[]) => {
				// Leaves out the clean up of expired sessions, which waits on a timer.
				return args.length === 1 ? await (args[0] as () => unknown)() : undefined;
			},
		},
	});
	vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => handle(new Request(input, init)));
};

/** Loads the app as the build of `confidential` or public client. */
const loadApp = async (confidential: boolean) => {
	vi.stubEnv('VITE_OAUTH_CLIENT_ID', CLIENT_ID);
	vi.stubEnv('VITE_OAUTH_REDIRECT_URI', `${APP}/oauth/callback`);
	vi.stubEnv('VITE_OAUTH_CLIENT_ASSERTION_URL', confidential ? ASSERTION_URL : '');
	vi.resetModules();

	const oauth = await import('./oauth');
	const { Multiagent } = await import('./classes/multiagent');

	return { ...oauth, Multiagent };
};

/** An OAuth account signed in earlier, whose access token has expired. */
const storeAccount = async () => {
	const session = {
		dpopKey: { ...(await generateJwk()), alg: 'ES256' },
		info: { sub: CAROL, aud: PDS, server: serverMetadata },
		token: {
			scope: 'atproto',
			type: 'DPoP',
			access: 'access',
			refresh: 'refresh',
			expires_at: Date.now() - 1,
		},
	};

	localStorage.setItem(
		'accs-oauth',
		JSON.stringify({
			$version: 1,
			active: CAROL,
			order: [CAROL],
			accounts: [{ did: CAROL, handle: 'carol.test', chat: false, reauth: false }],
		}),
	);
	localStorage.setItem(
		`atcute-oauth:sessions:${CAROL}`,
		JSON.stringify({ value: session, expiresAt: null, revision: 1 }),
	);
};

/** Checks an assertion the way the authorization server would, with the key set the Worker serves. */
const verifyAssertion = async (assertion: string) => {
	const { keys } = await (await fetch(`${APP}/oauth/jwks.json`)).json();
	const [header, payload, signature] = assertion.split('.');
	const jwk = keys.find((key: { kid: string }) => key.kid === decode(header).kid);

	const key = await crypto.subtle.importKey('jwk', jwk, ES256, false, ['verify']);
	const bytes = Uint8Array.from(atob(signature.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
		c.charCodeAt(0),
	);
	const valid = await crypto.subtle.verify(
		{ name: 'ECDSA', hash: 'SHA-256' },
		key,
		bytes,
		new TextEncoder().encode(`${header}.${payload}`),
	);

	return { valid, claims: decode(payload) };
};

beforeEach(async () => {
	sent = [];
	assertionRequests = 0;
	workerEnv = { OAUTH_PRIVATE_KEY: JSON.stringify(await generateJwk()) };
	stubBrowser();
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

describe('signing in', () => {
	it('sends an assertion from the Worker, bound to the DPoP key of the request', async () => {
		const { startOAuthLogin } = await loadApp(true);

		void startOAuthLogin({ target: { type: 'pds', serviceUrl: PDS } });
		await waitForRedirect();
		expect(sentTo('par')).toHaveLength(1);

		const [par] = sentTo('par');
		expect(par.body.get('client_id')).toBe(CLIENT_ID);
		expect(par.body.get('client_assertion_type')).toBe(
			'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
		);

		const { valid, claims } = await verifyAssertion(par.body.get('client_assertion')!);
		const dpopKey = decode(par.dpop!.split('.')[0]).jwk;

		expect(valid).toBe(true);
		expect(claims).toMatchObject({ iss: CLIENT_ID, sub: CLIENT_ID, aud: ISSUER });
		expect(claims.cnf).toEqual({ jkt: await thumbprint(dpopKey) });
	});

	it('uses the client of the domain the app is open on, from the same build', async () => {
		vi.stubGlobal('location', { origin: NEW_APP });
		const { startOAuthLogin } = await loadApp(true);

		void startOAuthLogin({ target: { type: 'pds', serviceUrl: PDS } });
		await waitForRedirect();

		const [par] = sentTo('par');
		expect(par.body.get('client_id')).toBe(`${NEW_APP}/oauth/client-metadata.json`);
		expect(par.body.get('redirect_uri')).toBe(`${NEW_APP}/oauth/callback`);

		const { valid, claims } = await verifyAssertion(par.body.get('client_assertion')!);
		expect(valid).toBe(true);
		expect(claims.iss).toBe(`${NEW_APP}/oauth/client-metadata.json`);
	});

	it('sends no assertion from a public client', async () => {
		const { startOAuthLogin } = await loadApp(false);

		void startOAuthLogin({ target: { type: 'pds', serviceUrl: PDS } });
		await waitForRedirect();
		expect(sentTo('par')).toHaveLength(1);

		expect(sentTo('par')[0].body.has('client_assertion')).toBe(false);
		expect(assertionRequests).toBe(0);
	});
});

describe('signing out', () => {
	it('sends an assertion with the revocation', async () => {
		await storeAccount();
		const { Multiagent } = await loadApp(true);

		new Multiagent('accs').logout(CAROL);
		await vi.waitFor(() => expect(sentTo('revoke')).toHaveLength(1));

		const [revoke] = sentTo('revoke');
		expect(revoke.body.get('token')).toBe('refresh');

		const { valid, claims } = await verifyAssertion(revoke.body.get('client_assertion')!);
		expect(valid).toBe(true);
		expect(claims).toMatchObject({ iss: CLIENT_ID, aud: ISSUER });
	});

	it('sends none from a public client', async () => {
		await storeAccount();
		const { Multiagent } = await loadApp(false);

		new Multiagent('accs').logout(CAROL);
		await vi.waitFor(() => expect(sentTo('revoke')).toHaveLength(1));

		expect(sentTo('revoke')[0].body.has('client_assertion')).toBe(false);
		expect(assertionRequests).toBe(0);
	});
});

describe('a refresh without an assertion', () => {
	it('keeps the session, and the account isn’t asked to sign in again', async () => {
		// The Worker can't sign, so the refresh never reaches the server.
		workerEnv = {};
		await storeAccount();
		const { Multiagent } = await loadApp(true);

		const multiagent = new Multiagent('accs');
		const { rpc } = await multiagent.connect(CAROL);
		const response = await rpc.get('app.bsky.actor.getProfile', { params: { actor: CAROL } });

		expect(response.ok).toBe(false);
		expect(assertionRequests).toBeGreaterThan(0);
		expect(sentTo('token')).toHaveLength(0);
		expect(localStorage.getItem(`atcute-oauth:sessions:${CAROL}`)).not.toBeNull();
		expect(multiagent.accounts.find((acc) => acc.did === CAROL)).toMatchObject({ reauth: false });
	});
});
