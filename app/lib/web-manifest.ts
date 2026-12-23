import type { ManifestOptions } from 'vite-plugin-pwa';

/** The installed app's manifest. The icons are in `desktop/public`. */
export const webManifest: Partial<ManifestOptions> = {
	name: 'Atmosdeck',
	short_name: 'Atmosdeck',
	description: 'A multi-column client for Bluesky and the AT Protocol.',
	display: 'standalone',
	// Identifies the app to browsers that have it installed, so it can't change.
	id: '/?source=pwa',
	start_url: '/?source=pwa',
	background_color: '#1B1F3B',
	theme_color: '#1B1F3B',
	scope: '/',
	icons: [
		{ src: 'icon-192.png', type: 'image/png', sizes: '192x192' },
		{ src: 'icon-512.png', type: 'image/png', sizes: '512x512' },
		{ src: 'icon-maskable-192.png', type: 'image/png', sizes: '192x192', purpose: 'maskable' },
		{ src: 'icon-maskable-512.png', type: 'image/png', sizes: '512x512', purpose: 'maskable' },
	],
};
