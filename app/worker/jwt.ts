// The little JWT and JWK handling the Worker needs, with Web Crypto only.
// Only ES256 (ECDSA on P-256 with SHA-256) is supported.

/** Web Crypto parameters to import a P-256 key. */
const P256_KEY = { name: 'ECDSA', namedCurve: 'P-256' } as const;
/** Web Crypto parameters to sign or verify with ES256. */
const ES256_SIGNATURE = { name: 'ECDSA', hash: 'SHA-256' } as const;

/** A P-256 coordinate or private scalar: 32 bytes in base64url. */
const KEY_PART = /^[A-Za-z0-9_-]{43}$/;

export interface PublicJwk {
	kty: 'EC';
	crv: 'P-256';
	x: string;
	y: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const toBase64Url = (bytes: Uint8Array): string => {
	let binary = '';
	for (const byte of bytes) {
		binary += String.fromCharCode(byte);
	}

	return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
};

/** @throws if `value` isn't base64url */
const fromBase64Url = (value: string): Uint8Array<ArrayBuffer> => {
	if (!/^[A-Za-z0-9_-]*$/.test(value)) {
		throw new TypeError(`not base64url`);
	}

	const binary = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
	return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};

const isRecord = (value: unknown): value is Record<string, unknown> => {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
};

/** Reads a P-256 public key, or returns `undefined` if `value` isn't one. */
export const readPublicJwk = (value: unknown): PublicJwk | undefined => {
	if (
		isRecord(value) &&
		value.kty === 'EC' &&
		value.crv === 'P-256' &&
		typeof value.x === 'string' &&
		typeof value.y === 'string' &&
		KEY_PART.test(value.x) &&
		KEY_PART.test(value.y)
	) {
		return { kty: 'EC', crv: 'P-256', x: value.x, y: value.y };
	}
};

/** The key's RFC 7638 thumbprint, as atproto uses for `kid` and `cnf.jkt`. */
export const getThumbprint = async ({ crv, kty, x, y }: PublicJwk): Promise<string> => {
	// The members in lexicographic order, with no whitespace.
	const canonical = JSON.stringify({ crv, kty, x, y });
	const digest = await crypto.subtle.digest('SHA-256', encoder.encode(canonical));

	return toBase64Url(new Uint8Array(digest));
};

export interface SigningKey {
	privateKey: CryptoKey;
	publicJwk: PublicJwk;
	kid: string;
}

/**
 * Reads the signing key from the Worker secret, a P-256 private JWK.
 * @throws if it's missing or unusable. The error never includes the secret.
 */
export const readSigningKey = async (secret: string | undefined): Promise<SigningKey> => {
	let value: unknown;
	try {
		value = JSON.parse(secret ?? '');
	} catch {
		throw new Error(`the signing key isn't JSON`);
	}

	const publicJwk = readPublicJwk(value);
	const d = isRecord(value) ? value.d : undefined;

	if (publicJwk === undefined || typeof d !== 'string' || !KEY_PART.test(d)) {
		throw new Error(`the signing key isn't a P-256 private key`);
	}

	let privateKey: CryptoKey;
	try {
		privateKey = await crypto.subtle.importKey('jwk', { ...publicJwk, d }, P256_KEY, false, ['sign']);
	} catch {
		throw new Error(`the signing key can't be imported`);
	}

	return { privateKey, publicJwk, kid: await getThumbprint(publicJwk) };
};

export const signJwt = async (
	header: Record<string, unknown>,
	payload: Record<string, unknown>,
	key: CryptoKey,
): Promise<string> => {
	const encode = (part: object) => toBase64Url(encoder.encode(JSON.stringify(part)));

	const input = `${encode(header)}.${encode(payload)}`;
	const signature = await crypto.subtle.sign(ES256_SIGNATURE, key, encoder.encode(input));

	return `${input}.${toBase64Url(new Uint8Array(signature))}`;
};

export interface DecodedJwt {
	header: Record<string, unknown>;
	payload: Record<string, unknown>;
	/** What the signature covers. */
	input: Uint8Array<ArrayBuffer>;
	signature: Uint8Array<ArrayBuffer>;
}

/** Splits and decodes a JWT without checking its signature, or returns `undefined` if it's malformed. */
export const decodeJwt = (jwt: string): DecodedJwt | undefined => {
	const parts = jwt.split('.');
	if (parts.length !== 3) {
		return;
	}

	try {
		const header: unknown = JSON.parse(decoder.decode(fromBase64Url(parts[0])));
		const payload: unknown = JSON.parse(decoder.decode(fromBase64Url(parts[1])));

		if (!isRecord(header) || !isRecord(payload)) {
			return;
		}

		return {
			header,
			payload,
			input: encoder.encode(`${parts[0]}.${parts[1]}`),
			signature: fromBase64Url(parts[2]),
		};
	} catch {
		return;
	}
};

/** Checks an ES256 signature made by `jwk`. */
export const verifySignature = async (jwt: DecodedJwt, jwk: PublicJwk): Promise<boolean> => {
	try {
		const key = await crypto.subtle.importKey('jwk', jwk, P256_KEY, false, ['verify']);
		return await crypto.subtle.verify(ES256_SIGNATURE, key, jwt.signature, jwt.input);
	} catch {
		return false;
	}
};
