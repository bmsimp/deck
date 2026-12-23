import { describe, expect, it } from 'vitest';

import worker from './index';

const ORIGIN = 'https://deck.rhinoautomator.com';
const CLIENT_ID = `${ORIGIN}/oauth-client-metadata.json`;
const JWKS_URL = `${ORIGIN}/oauth/jwks.json`;
const ASSERTION_URL = `${ORIGIN}/oauth/client-assertion`;
const AUD = 'https://bsky.social';

const ES256 = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIGN = { name: 'ECDSA', hash: 'SHA-256' } as const;

const encoder = new TextEncoder();

const base64url = (bytes: Uint8Array | string) => {
	const data = typeof bytes === 'string' ? encoder.encode(bytes) : bytes;
	return btoa(String.fromCharCode(...data))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replaceAll('=', '');
};

const decode = (segment: string) => {
	return JSON.parse(atob(segment.replaceAll('-', '+').replaceAll('_', '/')));
};

const generateKey = async () => {
	const pair = await crypto.subtle.generateKey(ES256, true, ['sign', 'verify']);
	const { kty, crv, x, y, d } = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as Record<
		string,
		string
	>;
	return { privateJwk: { kty, crv, x, y, d }, privateKey: pair.privateKey };
};

/** The signing key the Worker holds, made fresh for the tests. */
const secret = await generateKey();
const env = { OAUTH_PRIVATE_KEY: JSON.stringify(secret.privateJwk) };

const signJwt = async (header: object, payload: object, key: CryptoKey) => {
	const input = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
	const signature = await crypto.subtle.sign(SIGN, key, encoder.encode(input));
	return `${input}.${base64url(new Uint8Array(signature))}`;
};

/** A DPoP proof the way atcute makes one: `dpop+jwt`, ES256, the public key in the header. */
const createProof = async (
	options: { header?: object; payload?: object; jwk?: object; key?: CryptoKey } = {},
) => {
	const { privateJwk, privateKey } = await generateKey();
	const { kty, crv, x, y } = privateJwk;
	const jwk = options.jwk ?? { kty, crv, x, y, alg: 'ES256' };

	const proof = await signJwt(
		{ typ: 'dpop+jwt', alg: 'ES256', jwk, ...options.header },
		{
			htm: 'POST',
			htu: ASSERTION_URL,
			iat: Math.floor(Date.now() / 1_000),
			jti: crypto.randomUUID(),
			...options.payload,
		},
		options.key ?? privateKey,
	);

	return { proof, jwk: { kty, crv, x, y } };
};

const thumbprint = async ({ crv, kty, x, y }: { crv: string; kty: string; x: string; y: string }) => {
	const digest = await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify({ crv, kty, x, y })));
	return base64url(new Uint8Array(digest));
};

const requestAssertion = async (options: {
	proof?: string;
	origin?: string | null;
	body?: string;
	method?: string;
	env?: object;
	url?: string;
}) => {
	const headers = new Headers({ 'content-type': 'application/json' });
	if (options.origin !== null) {
		headers.set('origin', options.origin ?? ORIGIN);
	}
	if (options.proof !== undefined) {
		headers.set('dpop', options.proof);
	}

	const method = options.method ?? 'POST';
	const request = new Request(options.url ?? ASSERTION_URL, {
		method,
		headers,
		body: method === 'POST' ? (options.body ?? JSON.stringify({ aud: AUD })) : undefined,
	});

	return worker.fetch(request, (options.env ?? env) as any);
};

const getKeySet = async (method = 'GET', workerEnv: object = env) => {
	return worker.fetch(new Request(JWKS_URL, { method }), workerEnv as any);
};

/** Verifies an assertion the way an authorization server would, with the served key set. */
const verifyAssertion = async (assertion: string) => {
	const { keys } = await (await getKeySet()).json();
	const [header, payload, signature] = assertion.split('.');
	const { kid, alg } = decode(header);

	const jwk = keys.find((key: { kid: string }) => key.kid === kid);
	expect(jwk).toBeDefined();
	expect(alg).toBe('ES256');

	const key = await crypto.subtle.importKey('jwk', jwk, ES256, false, ['verify']);
	const bytes = Uint8Array.from(atob(signature.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
		c.charCodeAt(0),
	);
	const valid = await crypto.subtle.verify(SIGN, key, bytes, encoder.encode(`${header}.${payload}`));

	return { valid, header: decode(header), claims: decode(payload) };
};

describe('the key set', () => {
	it('holds the public half of the signing key, with its thumbprint as kid', async () => {
		const response = await getKeySet();
		const { kty, crv, x, y } = secret.privateJwk;

		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toBe('application/json');
		expect(await response.json()).toEqual({
			keys: [{ kty, crv, x, y, kid: await thumbprint({ kty, crv, x, y } as any), alg: 'ES256', use: 'sig' }],
		});
	});

	it('contains no private key material', async () => {
		const text = await (await getKeySet()).text();

		expect(text).not.toContain(secret.privateJwk.d!);
		expect(JSON.parse(text).keys[0]).not.toHaveProperty('d');
	});

	it('is only for GET', async () => {
		expect((await getKeySet('POST')).status).toBe(405);
	});
});

describe('a client assertion', () => {
	it('is signed for a proof made the way atcute makes one, with the right claims', async () => {
		const { proof, jwk } = await createProof();
		const before = Math.floor(Date.now() / 1_000);

		const response = await requestAssertion({ proof });

		expect(response.status).toBe(200);
		expect(response.headers.get('cache-control')).toBe('no-store');

		const body = await response.json();
		expect(body.client_assertion_type).toBe('urn:ietf:params:oauth:client-assertion-type:jwt-bearer');

		const { valid, header, claims } = await verifyAssertion(body.client_assertion);
		expect(valid).toBe(true);
		expect(header).toEqual({ alg: 'ES256', kid: await thumbprint(secret.privateJwk as any) });
		expect(claims).toEqual({
			iss: CLIENT_ID,
			sub: CLIENT_ID,
			aud: AUD,
			iat: expect.any(Number),
			exp: claims.iat + 60,
			jti: expect.any(String),
			cnf: { jkt: await thumbprint(jwk) },
		});
		expect(claims.iat).toBeGreaterThanOrEqual(before);
	});

	it('has a new jti every time', async () => {
		const first = await (await requestAssertion({ proof: (await createProof()).proof })).json();
		const second = await (await requestAssertion({ proof: (await createProof()).proof })).json();

		expect(decode(first.client_assertion.split('.')[1]).jti).not.toBe(
			decode(second.client_assertion.split('.')[1]).jti,
		);
	});

	it.each([
		['a missing origin', null],
		['another origin', 'https://evil.test'],
		['the dev preview', 'https://dev-deck.simpson-brian-m.workers.dev'],
	])('is refused for %s', async (_name, origin) => {
		const response = await requestAssertion({ proof: (await createProof()).proof, origin });

		expect(response.status).toBe(403);
		expect(response.headers.get('cache-control')).toBe('no-store');
	});

	it('is refused without a proof', async () => {
		expect((await requestAssertion({})).status).toBe(400);
	});

	it.each([
		['not a JWT', async () => 'not-a-jwt'],
		['two parts', async () => (await createProof()).proof.split('.').slice(0, 2).join('.')],
		['the wrong typ', async () => (await createProof({ header: { typ: 'JWT' } })).proof],
		['another alg', async () => (await createProof({ header: { alg: 'ES384' } })).proof],
		['alg none', async () => (await createProof({ header: { alg: 'none' } })).proof],
		['no key', async () => (await createProof({ jwk: undefined, header: { jwk: undefined } })).proof],
		[
			'a private key',
			async () => {
				const { privateJwk } = await generateKey();
				return (await createProof({ jwk: privateJwk })).proof;
			},
		],
		['an RSA key', async () => (await createProof({ jwk: { kty: 'RSA', n: 'AQAB', e: 'AQAB' } })).proof],
		[
			'a bad signature',
			async () => {
				const { privateKey } = await generateKey();
				return (await createProof({ key: privateKey })).proof;
			},
		],
		['the wrong htm', async () => (await createProof({ payload: { htm: 'GET' } })).proof],
		['the wrong htu', async () => (await createProof({ payload: { htu: `${ORIGIN}/other` } })).proof],
		[
			'another origin in htu',
			async () => (await createProof({ payload: { htu: 'https://evil.test/oauth/client-assertion' } })).proof,
		],
		['no jti', async () => (await createProof({ payload: { jti: undefined } })).proof],
		['an empty jti', async () => (await createProof({ payload: { jti: '' } })).proof],
		[
			'an old iat',
			async () => (await createProof({ payload: { iat: Math.floor(Date.now() / 1_000) - 301 } })).proof,
		],
		[
			'an iat in the future',
			async () => (await createProof({ payload: { iat: Math.floor(Date.now() / 1_000) + 301 } })).proof,
		],
		['no iat', async () => (await createProof({ payload: { iat: undefined } })).proof],
	])('is refused for a proof with %s', async (_name, make) => {
		const response = await requestAssertion({ proof: await make() });

		expect(response.status).toBe(400);
		expect(response.headers.get('cache-control')).toBe('no-store');
	});

	it('accepts an iat up to 5 minutes off', async () => {
		const now = Math.floor(Date.now() / 1_000);

		for (const iat of [now - 290, now + 290]) {
			const { proof } = await createProof({ payload: { iat } });
			expect((await requestAssertion({ proof })).status).toBe(200);
		}
	});

	it.each([
		['http', 'http://bsky.social'],
		['a path', 'https://bsky.social/oauth'],
		['a trailing slash', 'https://bsky.social/'],
		['a query', 'https://bsky.social?x=1'],
		['credentials', 'https://user@bsky.social'],
		['not a URL', 'bsky.social'],
		['a number', 1],
		['nothing', undefined],
	])('is refused for an aud with %s', async (_name, aud) => {
		const { proof } = await createProof();
		const response = await requestAssertion({ proof, body: JSON.stringify({ aud }) });

		expect(response.status).toBe(400);
	});

	it('is refused for a body that is not JSON', async () => {
		const { proof } = await createProof();
		expect((await requestAssertion({ proof, body: 'aud=https://bsky.social' })).status).toBe(400);
	});

	it('allows any server that is an https origin', async () => {
		const { proof } = await createProof();
		const response = await requestAssertion({
			proof,
			body: JSON.stringify({ aud: 'https://pds.example.com:8443' }),
		});

		expect(response.status).toBe(200);
		const { claims } = await verifyAssertion((await response.json()).client_assertion);
		expect(claims.aud).toBe('https://pds.example.com:8443');
	});

	it('takes iss and sub from config, never from the request', async () => {
		const { proof } = await createProof();
		const body = JSON.stringify({
			aud: AUD,
			iss: 'https://evil.test',
			sub: 'https://evil.test',
			client_id: 'x',
		});
		const { claims } = await verifyAssertion(
			(await (await requestAssertion({ proof, body })).json()).client_assertion,
		);

		expect(claims.iss).toBe(CLIENT_ID);
		expect(claims.sub).toBe(CLIENT_ID);
	});

	it.each(['GET', 'PUT', 'DELETE'])('is only for POST, not %s', async (method) => {
		const response = await requestAssertion({ proof: (await createProof()).proof, method });

		expect(response.status).toBe(405);
	});
});

describe('the new domain, atmosdeck.app', () => {
	const NEW_ORIGIN = 'https://atmosdeck.app';
	const NEW_URL = `${NEW_ORIGIN}/oauth/client-assertion`;

	it('gets assertions for its own client, signed with the same key', async () => {
		const { proof } = await createProof({ payload: { htu: NEW_URL } });
		const response = await requestAssertion({ proof, origin: NEW_ORIGIN, url: NEW_URL });

		expect(response.status).toBe(200);
		const { valid, claims } = await verifyAssertion((await response.json()).client_assertion);
		expect(valid).toBe(true);
		expect(claims.iss).toBe(`${NEW_ORIGIN}/oauth/client-metadata.json`);
		expect(claims.sub).toBe(claims.iss);
	});

	it('can’t use a proof made for the old domain, or the other way round', async () => {
		const old = await createProof();
		const next = await createProof({ payload: { htu: NEW_URL } });

		expect((await requestAssertion({ proof: old.proof, origin: NEW_ORIGIN, url: NEW_URL })).status).toBe(400);
		expect((await requestAssertion({ proof: next.proof })).status).toBe(400);
	});
});

describe('without a usable secret', () => {
	it.each([
		['missing', {}],
		['empty', { OAUTH_PRIVATE_KEY: '' }],
		['not JSON', { OAUTH_PRIVATE_KEY: 'nope' }],
		['a public key only', { OAUTH_PRIVATE_KEY: JSON.stringify({ ...secret.privateJwk, d: undefined }) }],
		['another curve', { OAUTH_PRIVATE_KEY: JSON.stringify({ ...secret.privateJwk, crv: 'P-384' }) }],
	])('both paths fail without saying why, when it is %s', async (_name, workerEnv) => {
		const keySet = await getKeySet('GET', workerEnv);
		const assertion = await requestAssertion({ proof: (await createProof()).proof, env: workerEnv });

		for (const response of [keySet, assertion]) {
			expect(response.status).toBe(500);
			expect(await response.json()).toEqual({ error: 'server_error' });
		}
	});
});

describe('other paths', () => {
	it('are not the script’s to answer', async () => {
		const response = await worker.fetch(new Request(`${ORIGIN}/some/path`), env as any);
		expect(response.status).toBe(404);
	});
});
