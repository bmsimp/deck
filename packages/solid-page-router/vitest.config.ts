import { defineConfig } from 'vitest/config';

// The Solid plugin in vite.config.ts would switch tests to a DOM environment;
// the routing tests are plain TypeScript and run in Node.
export default defineConfig({
	test: {
		environment: 'node',
	},
});
