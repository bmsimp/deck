// Rollback check: can the build before OAuth load what this build stores?
//
// Usage, from app/ in an environment with node_modules installed:
//   1. extract the previous build's sources (on a machine with the repo):
//        mkdir -p scripts/rollback-check/.old
//        git -C .. archive <old-ref> app/api app/utils app/desktop/globals app/desktop/lib \
//          | tar -x -C scripts/rollback-check/.old
//   2. node scripts/rollback-check/run.mjs
//
// The scripts aren't part of the app build or typecheck.
//
// Bundles new-build.ts against this tree and old-build.ts against the old
// tree with esbuild, then runs them in turn against one localStorage file.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

const require = createRequire(import.meta.url);
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }));

const here = path.dirname(new URL(import.meta.url).pathname);
const appDir = path.resolve(here, '../..');
// Set NEW_APP_DIR to check another revision's tree as the "new" build.
const newAppDir = process.env.NEW_APP_DIR ? path.resolve(process.env.NEW_APP_DIR) : appDir;
const oldAppDir = path.join(here, '.old/app');
const outDir = mkdtempSync(path.join(tmpdir(), 'rollback-check-'));
const storageFile = path.join(outDir, 'localStorage.json');

const env = {
	VITE_MODE: 'desktop',
	VITE_OAUTH_CLIENT_ID: 'http://localhost',
	VITE_OAUTH_REDIRECT_URI: 'http://127.0.0.1:35919/oauth/callback',
	VITE_OAUTH_SCOPE: 'atproto',
	VITE_OAUTH_FALLBACK_SCOPE: 'atproto transition:generic',
};

const bundle = async (entry, root, outfile) => {
	await esbuild.build({
		entryPoints: [path.join(here, entry)],
		outfile: path.join(outDir, outfile),
		bundle: true,
		format: 'esm',
		platform: 'node',
		// solid-js' browser build is the reactive one.
		conditions: ['browser'],
		alias: { '~': root },
		nodePaths: [path.join(appDir, 'node_modules')],
		define: { 'import.meta.env': JSON.stringify(env) },
		banner: {
			// The browser globals the code touches; localStorage comes from Node's webstorage.
			js: `globalThis.window = globalThis; globalThis.addEventListener ??= () => {};`,
		},
		logLevel: 'error',
	});
};

const run = (file, ...args) => {
	execFileSync(
		process.execPath,
		[
			'--no-warnings',
			'--experimental-webstorage',
			`--localstorage-file=${storageFile}`,
			path.join(outDir, file),
			...args,
		],
		{ stdio: 'inherit' },
	);
};

try {
	await bundle('new-build.ts', newAppDir, 'new.mjs');
	await bundle('old-build.ts', oldAppDir, 'old.mjs');

	console.log('== 1. new build: sign in with a password and an OAuth account, OAuth active');
	run('new.mjs', 'seed');
	console.log('\n== 2. roll back: previous build loads the same storage');
	run('old.mjs', 'switch');
	console.log('\n== 3. roll forward again: new build reloads');
	run('new.mjs', 'reload');
} finally {
	rmSync(outDir, { recursive: true, force: true });
}
