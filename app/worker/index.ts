// The Worker's script. It runs only for the two paths below (see
// `assets.run_worker_first` in wrangler.jsonc); everything else is served as
// static files. It makes the live site a confidential OAuth client: see
// docs/adr/0003-confidential-oauth-client.md.
//
// It stores nothing, and never logs proofs, assertions or keys.
import {
	type SigningKey,
	decodeJwt,
	getThumbprint,
	readPublicJwk,
	readSigningKey,
	signJwt,
	verifySignature,
} from './jwt';
import {
	CLIENT_ASSERTION_TYPE,
	OAUTH_CLIENT_ASSERTION_PATH,
	OAUTH_JWKS_PATH,
	OAUTH_METADATA_PATH,
	OAUTH_SIGNING_ALG,
	PRODUCTION_CLIENT,
} from './oauth-client';

export interface Env {
	/** The ES256 private key, as a JWK. A Worker secret, see docs/handoff/cloudflare-worker.md. */
	OAUTH_PRIVATE_KEY?: string;
}

const APP_ORIGIN = PRODUCTION_CLIENT.origin;
const CLIENT_ID = APP_ORIGIN + OAUTH_METADATA_PATH;
const CLIENT_ASSERTION_URL = APP_ORIGIN + OAUTH_CLIENT_ASSERTION_PATH;

/** How long an assertion is valid for. */
const ASSERTION_LIFETIME = 60;
/** How far a DPoP proof's `iat` may be from now, either way. */
const MAX_PROOF_AGE = 5 * 60;

const json = (body: unknown, status: number, headers?: Record<string, string>): Response => {
	return Response.json(body, { status, headers });
};

/** The signing key is missing or unusable. Never says why: the reason may be about the secret. */
const keyUnavailable = (headers?: Record<string, string>): Response => {
	console.error(`OAuth signing key missing or unusable`);
	return json({ error: 'server_error' }, 500, headers);
};

const loadKey = async (env: Env): Promise<SigningKey | undefined> => {
	try {
		return await readSigningKey(env.OAUTH_PRIVATE_KEY);
	} catch {
		return;
	}
};

const handleKeySet = async (request: Request, env: Env): Promise<Response> => {
	const headers = { 'cache-control': 'public, max-age=0, must-revalidate' };

	if (request.method !== 'GET') {
		return json({ error: 'method_not_allowed' }, 405, { ...headers, allow: 'GET' });
	}

	const key = await loadKey(env);
	if (key === undefined) {
		return keyUnavailable(headers);
	}

	return json(
		{ keys: [{ ...key.publicJwk, kid: key.kid, alg: OAUTH_SIGNING_ALG, use: 'sig' }] },
		200,
		headers,
	);
};

/**
 * Checks the DPoP proof that comes with a request for an assertion, and
 * returns the thumbprint of its key, or `undefined` if it isn't valid.
 */
const checkProof = async (proof: string | null): Promise<string | undefined> => {
	if (proof === null) {
		return;
	}

	const jwt = decodeJwt(proof);
	if (jwt === undefined) {
		return;
	}

	const { header, payload } = jwt;
	const jwk = readPublicJwk(header.jwk);

	if (
		header.typ !== 'dpop+jwt' ||
		// Proofs are checked with the same algorithm the Worker signs with.
		header.alg !== OAUTH_SIGNING_ALG ||
		jwk === undefined ||
		// A public key only
		(typeof header.jwk === 'object' && header.jwk !== null && 'd' in header.jwk)
	) {
		return;
	}

	const now = Math.floor(Date.now() / 1_000);
	const { htm, htu, jti, iat } = payload;

	if (
		htm !== 'POST' ||
		htu !== CLIENT_ASSERTION_URL ||
		typeof jti !== 'string' ||
		jti === '' ||
		typeof iat !== 'number' ||
		!Number.isFinite(iat) ||
		Math.abs(now - iat) > MAX_PROOF_AGE
	) {
		return;
	}

	if (!(await verifySignature(jwt, jwk))) {
		return;
	}

	return getThumbprint(jwk);
};

/** Whether `aud` is an `https` origin with nothing after it. Any server is allowed. */
const isServerOrigin = (aud: unknown): aud is string => {
	if (typeof aud !== 'string') {
		return false;
	}

	try {
		const url = new URL(aud);
		return url.protocol === 'https:' && url.origin === aud;
	} catch {
		return false;
	}
};

const handleClientAssertion = async (request: Request, env: Env): Promise<Response> => {
	const headers = { 'cache-control': 'no-store' };

	if (request.method !== 'POST') {
		return json({ error: 'method_not_allowed' }, 405, { ...headers, allow: 'POST' });
	}

	// Stops other web pages from using the endpoint. It isn't access control:
	// any program can send this header. See ADR 0003.
	if (request.headers.get('origin') !== APP_ORIGIN) {
		return json({ error: 'forbidden' }, 403, headers);
	}

	const jkt = await checkProof(request.headers.get('dpop'));
	if (jkt === undefined) {
		return json({ error: 'invalid_dpop_proof' }, 400, headers);
	}

	let aud: unknown;
	try {
		({ aud } = (await request.json()) as { aud?: unknown });
	} catch {
		return json({ error: 'invalid_request' }, 400, headers);
	}

	if (!isServerOrigin(aud)) {
		return json({ error: 'invalid_request' }, 400, headers);
	}

	const key = await loadKey(env);
	if (key === undefined) {
		return keyUnavailable(headers);
	}

	const iat = Math.floor(Date.now() / 1_000);
	const assertion = await signJwt(
		{ alg: OAUTH_SIGNING_ALG, kid: key.kid },
		{
			iss: CLIENT_ID,
			sub: CLIENT_ID,
			aud: aud,
			iat: iat,
			exp: iat + ASSERTION_LIFETIME,
			jti: crypto.randomUUID(),
			cnf: { jkt },
		},
		key.privateKey,
	);

	return json({ client_assertion: assertion, client_assertion_type: CLIENT_ASSERTION_TYPE }, 200, headers);
};

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const { pathname } = new URL(request.url);

		switch (pathname) {
			case OAUTH_JWKS_PATH:
				return handleKeySet(request, env);
			case OAUTH_CLIENT_ASSERTION_PATH:
				return handleClientAssertion(request, env);
		}

		// Only reached if `run_worker_first` lists a path this doesn't handle.
		return new Response(null, { status: 404 });
	},
};
