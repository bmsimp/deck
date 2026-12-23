// The OAuth clients and the paths the Worker serves. Shared by the build
// (`lib/oauth-client-metadata.ts`, the single source of truth for the client
// metadata) and the Worker's script, and kept out of `lib/` so that the Worker
// can be type-checked with the app.

export interface OAuthClient {
	/** Origin the build is served from. The `client_id` and redirect must live here. */
	origin: string;
	name: string;
	/**
	 * Whether the client signs its requests with a key the Worker holds, which
	 * gets it sessions of up to 2 years instead of 2 weeks. See ADR 0003.
	 */
	confidential: boolean;
}

/**
 * The live site's client. Its sessions belong to this origin: changing it makes a
 * new client, and every account has to sign in again. See ADR 0003.
 */
export const PRODUCTION_CLIENT: OAuthClient = {
	origin: 'https://atmosdeck.app',
	name: 'Atmosdeck',
	confidential: true,
};

/** The preview of the `dev` branch, whose address is the same for every build. */
export const DEV_PREVIEW_CLIENT: OAuthClient = {
	origin: 'https://dev-deck.simpson-brian-m.workers.dev',
	name: 'Atmosdeck (dev)',
	confidential: false,
};

export const OAUTH_METADATA_PATH = '/oauth-client-metadata.json';
export const OAUTH_CALLBACK_PATH = '/oauth/callback';

/** Served by the Worker in `worker/`: the public half of the signing key. */
export const OAUTH_JWKS_PATH = '/oauth/jwks.json';
/** Served by the Worker in `worker/`: signs a client assertion for the app. */
export const OAUTH_CLIENT_ASSERTION_PATH = '/oauth/client-assertion';

/** The algorithm of the signing key. */
export const OAUTH_SIGNING_ALG = 'ES256';

export const CLIENT_ASSERTION_TYPE = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer';
