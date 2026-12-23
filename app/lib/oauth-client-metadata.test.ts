import { build, resolveConfig } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { oauthClientMetadata } from './oauth-client-metadata';

const ENTRY = 'virtual:entry';

const stubOAuthEnv = () => {
	for (const name of ['CLIENT_ID', 'REDIRECT_URI', 'SCOPE', 'FALLBACK_SCOPE', 'CLIENT_ASSERTION_URL']) {
		vi.stubEnv(`VITE_OAUTH_${name}`, undefined);
	}
};

/** Builds a tiny app with the plugin, as Cloudflare would for `branch`. */
const buildOnBranch = async (branch: string | undefined) => {
	vi.stubEnv('WORKERS_CI_BRANCH', branch);

	// The plugin sets these on `process.env`; stubbing them restores them afterwards.
	stubOAuthEnv();

	const result = await build({
		configFile: false,
		envFile: false,
		logLevel: 'silent',
		plugins: [
			oauthClientMetadata(),
			{
				name: 'entry',
				resolveId: (id) => (id === ENTRY ? id : undefined),
				load: (id) =>
					id === ENTRY
						? `export const clientId = import.meta.env.VITE_OAUTH_CLIENT_ID;
							export const redirectUri = import.meta.env.VITE_OAUTH_REDIRECT_URI;
							export const scope = import.meta.env.VITE_OAUTH_SCOPE;
							export const clientAssertionUrl = import.meta.env.VITE_OAUTH_CLIENT_ASSERTION_URL;`
						: undefined,
			},
		],
		build: {
			write: false,
			minify: false,
			rollupOptions: { input: ENTRY, preserveEntrySignatures: 'strict' },
		},
	});

	const { output } = result as Extract<typeof result, { output: unknown }>;

	const asset = output.find((file) => file.fileName === 'oauth-client-metadata.json');
	const chunk = output.find((file) => file.type === 'chunk');
	if (asset?.type !== 'asset' || chunk?.type !== 'chunk') {
		throw new Error(`build is missing the metadata file or the entry`);
	}

	const app = await import(`data:text/javascript,${encodeURIComponent(chunk.code)}`);

	const moved = output.find((file) => file.fileName === 'oauth/client-metadata.json');

	return {
		file: String(asset.source),
		/** The file of the client at atmosdeck.app, if there's one */
		movedFile: moved?.type === 'asset' ? String(moved.source) : undefined,
		app,
	};
};

/** What `deck.rhinoautomator.com` served on 2026-12-17, plus the video upload and feed feedback scopes and the signing key. */
const PRODUCTION_FILE = `{
	"client_id": "https://deck.rhinoautomator.com/oauth-client-metadata.json",
	"client_name": "Atmosdeck",
	"client_uri": "https://deck.rhinoautomator.com",
	"redirect_uris": [
		"https://deck.rhinoautomator.com/oauth/callback"
	],
	"scope": "atproto include:app.bsky.authFullApp?aud=did:web:api.bsky.app%23bsky_appview include:chat.bsky.authFullChatClient?aud=did:web:api.bsky.chat%23bsky_chat blob:image/* rpc:app.bsky.actor.getPreferences?aud=* rpc:app.bsky.actor.putPreferences?aud=* rpc:com.atproto.moderation.createReport?aud=* rpc:app.bsky.video.getUploadLimits?aud=* rpc:com.atproto.repo.uploadBlob?aud=* blob:text/vtt rpc:app.bsky.feed.sendInteractions?aud=* transition:generic transition:chat.bsky",
	"grant_types": [
		"authorization_code",
		"refresh_token"
	],
	"response_types": [
		"code"
	],
	"token_endpoint_auth_method": "private_key_jwt",
	"token_endpoint_auth_signing_alg": "ES256",
	"jwks_uri": "https://deck.rhinoautomator.com/oauth/jwks.json",
	"application_type": "web",
	"dpop_bound_access_tokens": true
}
`;

afterEach(() => {
	vi.unstubAllEnvs();
});

describe('OAuth client of a build', () => {
	it('is the dev client on the dev branch', async () => {
		const { file, movedFile, app } = await buildOnBranch('dev');
		const { token_endpoint_auth_signing_alg, jwks_uri, ...production } = JSON.parse(PRODUCTION_FILE);

		expect(JSON.parse(file)).toEqual({
			...production,
			client_id: 'https://dev-deck.simpson-brian-m.workers.dev/oauth-client-metadata.json',
			client_name: 'Atmosdeck (dev)',
			client_uri: 'https://dev-deck.simpson-brian-m.workers.dev',
			redirect_uris: ['https://dev-deck.simpson-brian-m.workers.dev/oauth/callback'],
			token_endpoint_auth_method: 'none',
		});
		expect(file).not.toContain('jwks_uri');
		expect(movedFile).toBeUndefined();
		expect(app.clientAssertionUrl).toBe('');
		expect(app.clientId).toBe('https://dev-deck.simpson-brian-m.workers.dev/oauth-client-metadata.json');
		expect(app.redirectUri).toBe('https://dev-deck.simpson-brian-m.workers.dev/oauth/callback');
	});

	it.each([
		['trunk', 'trunk'],
		['a feature branch', 'feat/dev-signin'],
		['no branch', undefined],
	])('is the production client on %s', async (_name, branch) => {
		const { file, app } = await buildOnBranch(branch);

		expect(file).toBe(PRODUCTION_FILE);
		expect(app.clientId).toBe('https://deck.rhinoautomator.com/oauth-client-metadata.json');
		expect(app.redirectUri).toBe('https://deck.rhinoautomator.com/oauth/callback');
		expect(app.clientAssertionUrl).toBe('https://deck.rhinoautomator.com/oauth/client-assertion');
	});

	it('comes with one for atmosdeck.app on trunk, the same apart from its addresses', async () => {
		const { movedFile } = await buildOnBranch('trunk');

		expect(JSON.parse(movedFile!)).toEqual({
			...JSON.parse(PRODUCTION_FILE),
			client_id: 'https://atmosdeck.app/oauth/client-metadata.json',
			client_uri: 'https://atmosdeck.app',
			redirect_uris: ['https://atmosdeck.app/oauth/callback'],
			jwks_uri: 'https://atmosdeck.app/oauth/jwks.json',
		});
	});

	it('is public on the dev server', async () => {
		stubOAuthEnv();
		await resolveConfig({ configFile: false, envFile: false, plugins: [oauthClientMetadata()] }, 'serve');

		expect(process.env.VITE_OAUTH_CLIENT_ID).toMatch(/^http:\/\/localhost\?/);
		expect(process.env.VITE_OAUTH_CLIENT_ASSERTION_URL).toBe('');
	});

	it('requests the same scopes on both', async () => {
		const dev = await buildOnBranch('dev');
		const trunk = await buildOnBranch('trunk');

		expect(dev.app.scope).toBe(trunk.app.scope);
	});
});
