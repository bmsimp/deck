import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { unstable_readConfig } from 'wrangler';

import { OAUTH_CLIENT_ASSERTION_PATH, OAUTH_JWKS_PATH } from '../worker/oauth-client';

describe('the Worker config', () => {
	it('runs the script for exactly the paths it handles, and needs the key outside previews', () => {
		const config = unstable_readConfig({
			config: fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)),
		});

		expect(config.main).toMatch(/worker[\\/]index\.ts$/);
		expect(config.assets?.run_worker_first).toEqual([OAUTH_JWKS_PATH, OAUTH_CLIENT_ASSERTION_PATH]);
		expect(config.assets?.not_found_handling).toBe('single-page-application');
		expect(config.secrets?.required).toEqual(['OAUTH_PRIVATE_KEY']);
		expect(config.previews?.secrets?.required ?? []).toEqual([]);
	});

	// A deploy detaches a custom domain that isn't listed, and the old one still
	// has to load, so that settings can be exported from it.
	it('serves exactly the live domain and the old one', () => {
		const config = unstable_readConfig({
			config: fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)),
		});

		expect(config.routes).toEqual([
			{ pattern: 'atmosdeck.app', custom_domain: true },
			{ pattern: 'deck.rhinoautomator.com', custom_domain: true },
		]);
	});
});
