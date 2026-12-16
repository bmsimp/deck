import * as path from 'node:path';

import { defineConfig } from 'vitest/config';

import { oauthClientMetadata } from './lib/oauth-client-metadata';

// Separate from vite.config.ts, whose `root` is `desktop/` and whose Solid and
// PWA plugins aren't needed to run plain TypeScript tests in Node. The OAuth
// plugin is kept because modules read its `import.meta.env.VITE_OAUTH_*` values
// on import.
export default defineConfig({
	plugins: [oauthClientMetadata()],
	resolve: {
		extensions: ['.desktop.ts', '.desktop.tsx', '.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json'],
		alias: {
			'~': path.join(__dirname, '.'),
		},
	},
	test: {
		include: ['**/*.test.ts'],
		environment: 'node',
	},
});
