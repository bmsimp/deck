// The OAuth clients and the paths the Worker serves. Shared by the build
// (`lib/oauth-client-metadata.ts`, the single source of truth for the client
// metadata) and the Worker's script, and kept out of `lib/` so that the Worker
// can be type-checked with the app.

export interface OAuthClient {
	/** Origin the build is served from. The `client_id` and redirect must live here. */
	origin: string;
	name: string;
	/** Where its metadata file is. Together with the origin, this is the `client_id`, so it can't change. */
	metadataPath: string;
	/**
	 * Whether the client signs its requests with a key the Worker holds, which
	 * gets it sessions of up to 2 years instead of 2 weeks. See ADR 0003.
	 */
	confidential: boolean;
}

export const OAUTH_METADATA_PATH = '/oauth-client-metadata.json';

export const PRODUCTION_CLIENT: OAuthClient = {
	origin: 'https://deck.rhinoautomator.com',
	name: 'Atmosdeck',
	metadataPath: OAUTH_METADATA_PATH,
	confidential: true,
};

/**
 * The app's new address (bmsimp/deck#180). One deployment serves both, with the
 * same files, so its metadata needs a path of its own. A session belongs to the
 * client that started it, so accounts sign in once more here.
 */
export const APP_DOMAIN_CLIENT: OAuthClient = {
	origin: 'https://atmosdeck.app',
	name: 'Atmosdeck',
	metadataPath: '/oauth/client-metadata.json',
	confidential: true,
};

/** Every client the live deployment serves. */
export const LIVE_CLIENTS: readonly OAuthClient[] = [PRODUCTION_CLIENT, APP_DOMAIN_CLIENT];

/** The live client served from `origin`, if it's one of ours. */
export const findLiveClient = (origin: string | null | undefined): OAuthClient | undefined => {
	return LIVE_CLIENTS.find((client) => client.origin === origin);
};

/** The preview of the `dev` branch, whose address is the same for every build. */
export const DEV_PREVIEW_CLIENT: OAuthClient = {
	origin: 'https://dev-deck.simpson-brian-m.workers.dev',
	name: 'Atmosdeck (dev)',
	metadataPath: OAUTH_METADATA_PATH,
	confidential: false,
};

export const OAUTH_CALLBACK_PATH = '/oauth/callback';

/** Served by the Worker in `worker/`: the public half of the signing key. */
export const OAUTH_JWKS_PATH = '/oauth/jwks.json';
/** Served by the Worker in `worker/`: signs a client assertion for the app. */
export const OAUTH_CLIENT_ASSERTION_PATH = '/oauth/client-assertion';

/** The algorithm of the signing key. */
export const OAUTH_SIGNING_ALG = 'ES256';

export const CLIENT_ASSERTION_TYPE = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer';

/** The addresses a client goes by, the same for its metadata, the app and the Worker. */
export const getClientUrls = ({ origin, metadataPath, confidential }: OAuthClient) => {
	return {
		clientId: origin + metadataPath,
		redirectUri: origin + OAUTH_CALLBACK_PATH,
		/** Empty for a public client, which never asks the Worker for assertions. */
		clientAssertionUrl: confidential ? origin + OAUTH_CLIENT_ASSERTION_PATH : '',
	};
};
