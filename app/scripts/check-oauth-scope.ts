// Checks that an authorization server accepts our OAuth scope string, by running
// the pushed authorization request (PAR) step with the loopback client. Needs no
// login: PAR fails with `invalid_scope` before any user interaction if the scope
// is rejected.
//
//   node --experimental-strip-types --experimental-webstorage \
//     --localstorage-file=/tmp/oauth-check.json scripts/check-oauth-scope.ts [target] [scope]
//
// `target` defaults to https://bsky.social (a PDS URL, or a handle/DID).
import {
	CompositeDidDocumentResolver,
	LocalActorResolver,
	PlcDidDocumentResolver,
	WebDidDocumentResolver,
	XrpcHandleResolver,
} from '@atcute/identity-resolver';
import { configureOAuth, createAuthorizationUrl } from '@atcute/oauth-browser-client';

import {
	OAUTH_CALLBACK_PATH,
	OAUTH_DEV_HOST,
	OAUTH_FALLBACK_SCOPE,
	OAUTH_SCOPE,
	createLoopbackClientId,
} from '../lib/oauth-client-metadata.ts';

// Browser APIs the library needs that Node 22 lacks. This is a single process,
// so a lock that just runs the callback is enough.
(globalThis as any).addEventListener ??= () => {};
if (!('locks' in navigator)) {
	Object.defineProperty(navigator, 'locks', {
		value: { request: (_name: string, callback: () => unknown) => Promise.resolve().then(callback) },
	});
}

const [target = 'https://bsky.social', scopeArg = 'default'] = process.argv.slice(2);

const redirectUri = `http://${OAUTH_DEV_HOST}:35919${OAUTH_CALLBACK_PATH}`;
const clientId = createLoopbackClientId(redirectUri);

configureOAuth({
	metadata: { client_id: clientId, redirect_uri: redirectUri },
	identityResolver: new LocalActorResolver({
		handleResolver: new XrpcHandleResolver({ serviceUrl: 'https://public.api.bsky.app' }),
		didDocumentResolver: new CompositeDidDocumentResolver({
			methods: { plc: new PlcDidDocumentResolver(), web: new WebDidDocumentResolver() },
		}),
	}),
});

const scope =
	scopeArg === 'default' ? OAUTH_SCOPE : scopeArg === 'fallback' ? OAUTH_FALLBACK_SCOPE : scopeArg;

console.log(`client_id: ${clientId}`);
console.log(`target:    ${target}`);
console.log(`scope:     ${scope}`);

try {
	const url = await createAuthorizationUrl({
		target: /^https?:/.test(target)
			? { type: 'pds', serviceUrl: target }
			: { type: 'account', identifier: target as any },
		scope,
	});

	console.log(`OK, authorization URL: ${url.href}`);
} catch (err: any) {
	console.error(`FAILED: ${err?.name}: ${err?.error ?? ''} ${err?.description ?? err?.message}`);
	process.exitCode = 1;
}

// The library keeps a cross-tab BroadcastChannel open.
process.exit();
