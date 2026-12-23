import * as path from 'node:path';

import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import solid from 'vite-plugin-solid';

import { oauthClientMetadata } from './lib/oauth-client-metadata';
import { webManifest } from './lib/web-manifest';

export default defineConfig({
	root: 'desktop',
	plugins: [
		oauthClientMetadata(),
		solid({
			babel: {
				plugins: [['babel-plugin-transform-typescript-const-enums']],
			},
		}),
		VitePWA({
			registerType: 'prompt',
			injectRegister: null,
			workbox: {
				globPatterns: ['**/*.{js,css,html,svg,jpg,png,woff2}'],
				cleanupOutdatedCaches: true,
			},
			manifest: webManifest,
		}),
	],
	server: {
		port: 35919,
	},
	build: {
		minify: 'terser',
		sourcemap: true,
		target: 'esnext',
		modulePreload: false,
		rollupOptions: {
			output: {
				chunkFileNames: 'assets/[hash].js',
			},
		},
		terserOptions: {
			compress: {
				passes: 2,
			},
		},
	},
	resolve: {
		extensions: ['.desktop.ts', '.desktop.tsx', '.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json'],
		alias: {
			'~': path.join(__dirname, '.'),
		},
	},
});
