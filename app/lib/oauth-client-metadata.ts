import type { Plugin } from 'vite';

/**
 * Single source of truth for the atproto OAuth client.
 *
 * The plugin below emits `oauth-client-metadata.json` into the build output and
 * exposes the same values to the app as `import.meta.env.VITE_OAUTH_*`, so the
 * scope string the app requests can't drift from the one the metadata declares.
 */

interface OAuthClient {
	/** Origin the build is served from. The `client_id` and redirect must live here. */
	origin: string;
	name: string;
}

const PRODUCTION_CLIENT: OAuthClient = {
	origin: 'https://deck.rhinoautomator.com',
	name: 'Skeetdeck',
};

/** The preview of the `dev` branch, whose address is the same for every build. */
const DEV_PREVIEW_CLIENT: OAuthClient = {
	origin: 'https://dev-deck.simpson-brian-m.workers.dev',
	name: 'Skeetdeck (dev)',
};

export const OAUTH_METADATA_PATH = '/oauth-client-metadata.json';
export const OAUTH_CALLBACK_PATH = '/oauth/callback';

/** Granular scopes, requested by default. */
export const OAUTH_SCOPE = [
	'atproto',
	'include:app.bsky.authFullApp?aud=did:web:api.bsky.app%23bsky_appview',
	'include:chat.bsky.authFullChatClient?aud=did:web:api.bsky.chat%23bsky_chat',
	'blob:image/*',
	'rpc:app.bsky.actor.getPreferences?aud=*',
	'rpc:app.bsky.actor.putPreferences?aud=*',
	'rpc:com.atproto.moderation.createReport?aud=*',
	// Service auth tokens for uploading videos. The first is for the video
	// service, the second lets it store the processed video on the account's PDS.
	// Both name a bare DID as their audience, which a scope can only match with
	// `*`. The video itself needs no `blob:` scope, since we never upload it to
	// the PDS ourselves.
	'rpc:app.bsky.video.getUploadLimits?aud=*',
	'rpc:com.atproto.repo.uploadBlob?aud=*',
	// Video captions
	'blob:text/vtt',
	// Feedback goes to the service that runs the feed, which can be any. The
	// permission set above only covers sending it to the AppView.
	'rpc:app.bsky.feed.sendInteractions?aud=*',
].join(' ');

/** Transitional scopes, requested once if the server rejects {@link OAUTH_SCOPE} with `invalid_scope`. */
export const OAUTH_FALLBACK_SCOPE = 'atproto transition:generic transition:chat.bsky';

/**
 * Every scope the client may request. Authorization servers reject a request
 * for a scope the client metadata doesn't declare, so the fallback's
 * transitional scopes have to be declared too.
 */
export const OAUTH_DECLARED_SCOPE = [
	...new Set([...OAUTH_SCOPE.split(' '), ...OAUTH_FALLBACK_SCOPE.split(' ')]),
].join(' ');

/** Loopback host for local development; atproto OAuth forbids `localhost` redirects. */
export const OAUTH_DEV_HOST = '127.0.0.1';

/** @param branch the branch Cloudflare is building, if any */
const createClientMetadata = (branch: string | undefined) => {
	const { origin, name } = branch === 'dev' ? DEV_PREVIEW_CLIENT : PRODUCTION_CLIENT;

	return {
		client_id: origin + OAUTH_METADATA_PATH,
		client_name: name,
		client_uri: origin,
		redirect_uris: [origin + OAUTH_CALLBACK_PATH],
		scope: OAUTH_DECLARED_SCOPE,
		grant_types: ['authorization_code', 'refresh_token'],
		response_types: ['code'],
		token_endpoint_auth_method: 'none',
		application_type: 'web',
		dpop_bound_access_tokens: true,
	};
};

/** Loopback client IDs carry their redirect URI and scope as query parameters. */
export const createLoopbackClientId = (redirectUri: string) => {
	return (
		`http://localhost` +
		`?redirect_uri=${encodeURIComponent(redirectUri)}` +
		`&scope=${encodeURIComponent(OAUTH_DECLARED_SCOPE)}`
	);
};

/**
 * Builds use the hosted client metadata: the `dev` branch's preview has its own
 * client, and every other build uses production's. The dev server uses the
 * loopback client on `http://127.0.0.1:<port>`, so its port is pinned.
 */
export const oauthClientMetadata = (): Plugin => {
	const metadata = createClientMetadata(process.env.WORKERS_CI_BRANCH);

	return {
		name: 'oauth-client-metadata',
		config(config, { command }) {
			let clientId: string;
			let redirectUri: string;

			if (command === 'build') {
				clientId = metadata.client_id;
				redirectUri = metadata.redirect_uris[0];
			} else {
				const port = config.server?.port ?? 5173;

				redirectUri = `http://${OAUTH_DEV_HOST}:${port}${OAUTH_CALLBACK_PATH}`;
				clientId = createLoopbackClientId(redirectUri);
			}

			process.env.VITE_OAUTH_CLIENT_ID = clientId;
			process.env.VITE_OAUTH_REDIRECT_URI = redirectUri;
			process.env.VITE_OAUTH_SCOPE = OAUTH_SCOPE;
			process.env.VITE_OAUTH_FALLBACK_SCOPE = OAUTH_FALLBACK_SCOPE;

			if (command !== 'build') {
				return {
					server: { host: config.server?.host ?? OAUTH_DEV_HOST, strictPort: true },
				};
			}
		},
		generateBundle() {
			this.emitFile({
				type: 'asset',
				fileName: OAUTH_METADATA_PATH.slice(1),
				source: JSON.stringify(metadata, null, '\t') + '\n',
			});
		},
	};
};
