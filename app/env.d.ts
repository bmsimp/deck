/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/vanillajs" />

/// <reference types="dom-close-watcher" />
/// <reference types="dom-navigation" />

interface ImportMetaEnv {
	readonly VITE_BRAND_NAME: string;
	// readonly VITE_BRAND_VERSION: string;

	readonly VITE_MODE: 'desktop' | 'mobile';

	/** Enables the GIF picker. Visible to anyone using the app, it isn't a secret. */
	readonly VITE_KLIPY_KEY?: string;

	// Set by the `oauth-client-metadata` plugin in `lib/oauth-client-metadata.ts`
	readonly VITE_OAUTH_CLIENT_ID: string;
	readonly VITE_OAUTH_REDIRECT_URI: string;
	readonly VITE_OAUTH_SCOPE: string;
	readonly VITE_OAUTH_FALLBACK_SCOPE: string;
	/** Where to get client assertions from, or empty if the client is public. */
	readonly VITE_OAUTH_CLIENT_ASSERTION_URL: string;

	// readonly VITE_GIT_SOURCE: string;
	// readonly VITE_GIT_COMMIT: string;
	// readonly VITE_GIT_BRANCH: string;
}

// `@types/dom-navigation` doesn't inject a global.
declare var navigation: Navigation;

interface Window {
	ENV: {
		VERSION: string;
		GIT_SOURCE: string;
		GIT_COMMIT: string;
		GIT_BRANCH: string;
	};
}
