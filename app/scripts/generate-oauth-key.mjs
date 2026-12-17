// Makes a new OAuth signing key for the live site's Worker and writes it to
// standard output, to be piped straight into Wrangler so that it's never
// written to disk, committed or shown:
//
//   node app/scripts/generate-oauth-key.mjs | npx wrangler secret put OAUTH_PRIVATE_KEY --name deck
//
// Replacing the key signs every account out once. See
// docs/handoff/cloudflare-worker.md and docs/adr/0003-confidential-oauth-client.md.
//
// It refuses to print the key to a terminal. It prints the key's ID (`kid`) to
// standard error, which is safe to share: it's a hash of the public key.
import { webcrypto } from 'node:crypto';
import process from 'node:process';

if (process.stdout.isTTY) {
	console.error(
		'Refusing to print a private key to the terminal. Pipe it into `wrangler secret put` instead:',
	);
	console.error(
		'  node app/scripts/generate-oauth-key.mjs | npx wrangler secret put OAUTH_PRIVATE_KEY --name deck',
	);
	process.exit(1);
}

const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
const { kty, crv, x, y, d } = await webcrypto.subtle.exportKey('jwk', pair.privateKey);

// RFC 7638 thumbprint, the same `kid` the Worker serves in its key set.
const canonical = JSON.stringify({ crv, kty, x, y });
const kid = Buffer.from(await webcrypto.subtle.digest('SHA-256', Buffer.from(canonical))).toString(
	'base64url',
);

process.stdout.write(JSON.stringify({ kty, crv, x, y, d }));
console.error(`New OAuth signing key, kid ${kid}`);
