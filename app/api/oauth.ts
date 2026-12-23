import {
	CompositeDidDocumentResolver,
	LocalActorResolver,
	PlcDidDocumentResolver,
	type ResolvedActor,
	WebDidDocumentResolver,
	XrpcHandleResolver,
} from '@atcute/identity-resolver';
import { type ActorIdentifier, isActorIdentifier } from '@atcute/lexicons/syntax';
import {
	type AuthorizeTargetOptions,
	type ClientAssertionFetcher,
	OAuthResponseError,
	configureOAuth,
	createAuthorizationUrl,
} from '@atcute/oauth-browser-client';

import { CLIENT_ASSERTION_TYPE, findLiveClient, getClientUrls } from '../worker/oauth-client';

// These come from `lib/oauth-client-metadata.ts`, the same source as the
// generated `oauth-client-metadata.json`.
export const OAUTH_SCOPE = import.meta.env.VITE_OAUTH_SCOPE;
export const OAUTH_FALLBACK_SCOPE = import.meta.env.VITE_OAUTH_FALLBACK_SCOPE;

export const OAUTH_CALLBACK_PATH = new URL(import.meta.env.VITE_OAUTH_REDIRECT_URI).pathname;

export class OAuthUnsupportedError extends Error {
	constructor() {
		super(`This browser doesn't support the Web Locks API, which is needed to sign in with Bluesky`);
		this.name = 'OAuthUnsupportedError';
	}
}

/** atcute serializes token refreshes across tabs with Web Locks, it can't work without it. */
export const isOAuthSupported = (): boolean => {
	return typeof navigator !== 'undefined' && navigator.locks !== undefined;
};

// Bluesky's AppView resolves handles, since web apps lack direct DNS access.
const identityResolver = new LocalActorResolver({
	handleResolver: new XrpcHandleResolver({
		serviceUrl: 'https://public.api.bsky.app',
	}),
	didDocumentResolver: new CompositeDidDocumentResolver({
		methods: {
			plc: new PlcDidDocumentResolver(),
			web: new WebDidDocumentResolver(),
		},
	}),
});

/** Resolves a DID or handle to its verified handle and PDS. */
export const resolveActor = (actor: ActorIdentifier): Promise<ResolvedActor> => {
	return identityResolver.resolve(actor);
};

/**
 * The client this page signs in as. The live site is on two domains, each with
 * a client of its own; everything else uses the one it was built with.
 */
const liveClient = findLiveClient(globalThis.location?.origin);
const {
	clientId: CLIENT_ID,
	redirectUri: REDIRECT_URI,
	/** Where the Worker signs client assertions. Empty for public clients. */
	clientAssertionUrl: CLIENT_ASSERTION_URL,
} = liveClient
	? getClientUrls(liveClient)
	: {
			clientId: import.meta.env.VITE_OAUTH_CLIENT_ID,
			redirectUri: import.meta.env.VITE_OAUTH_REDIRECT_URI,
			clientAssertionUrl: import.meta.env.VITE_OAUTH_CLIENT_ASSERTION_URL,
		};

/**
 * Asks the Worker to sign a client assertion for the authorization server
 * `aud`, bound to the DPoP key of the request it goes with.
 * @throws if the Worker doesn't sign one. A refresh that fails this way leaves
 * the session as it was.
 */
const fetchClientAssertion: ClientAssertionFetcher = async ({ aud, createDpopProof }) => {
	const response = await fetch(CLIENT_ASSERTION_URL, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			dpop: await createDpopProof(CLIENT_ASSERTION_URL),
		},
		body: JSON.stringify({ aud }),
	});

	if (!response.ok) {
		throw new Error(`Couldn't get a client assertion (HTTP ${response.status})`);
	}

	const { client_assertion, client_assertion_type } = await response.json();

	if (typeof client_assertion !== 'string' || client_assertion_type !== CLIENT_ASSERTION_TYPE) {
		throw new Error(`Couldn't get a client assertion (malformed response)`);
	}

	return { client_assertion, client_assertion_type };
};

let configured = false;

/**
 * Configures the OAuth client. Safe to call more than once.
 * @throws {OAuthUnsupportedError} if Web Locks isn't available
 */
export const setupOAuth = (): void => {
	if (!isOAuthSupported()) {
		throw new OAuthUnsupportedError();
	}

	if (configured) {
		return;
	}

	configured = true;

	configureOAuth({
		metadata: {
			client_id: CLIENT_ID,
			redirect_uri: REDIRECT_URI,
		},
		identityResolver: identityResolver,
		fetchClientAssertion: CLIENT_ASSERTION_URL ? fetchClientAssertion : undefined,
	});
};

/**
 * Turns user input into an authorization target: a PDS URL, or a handle/DID.
 * Returns `undefined` if it's neither.
 */
export const parseOAuthTarget = (input: string): AuthorizeTargetOptions | undefined => {
	const value = input.trim();

	if (/^https?:\/\//i.test(value)) {
		try {
			const url = new URL(value);
			return { type: 'pds', serviceUrl: url.origin };
		} catch {
			return;
		}
	}

	const identifier = value.replace(/^@/, '').toLowerCase();
	if (isActorIdentifier(identifier)) {
		return { type: 'account', identifier };
	}
};

export interface StartOAuthLoginOptions {
	target: AuthorizeTargetOptions;
	/** Pass `'login'` when adding another account, so the existing browser session isn't reused. */
	prompt?: 'login';
}

/**
 * Starts the authorization flow and redirects the page away. Requests the
 * granular scopes first, and retries once with the transitional scopes if the
 * server rejects them with `invalid_scope`.
 */
export const startOAuthLogin = async ({ target, prompt }: StartOAuthLoginOptions): Promise<never> => {
	setupOAuth();

	let url: URL;
	try {
		url = await createAuthorizationUrl({ target, scope: OAUTH_SCOPE, prompt });
	} catch (err) {
		if (!(err instanceof OAuthResponseError && err.error === 'invalid_scope')) {
			throw err;
		}

		url = await createAuthorizationUrl({ target, scope: OAUTH_FALLBACK_SCOPE, prompt });
	}

	// Let the browser persist local storage before navigating away.
	await new Promise((resolve) => setTimeout(resolve, 200));

	window.location.assign(url);

	// The page is navigating away.
	return new Promise<never>(() => {});
};

interface RpcScope {
	methods: string[];
	audience: string | null;
}

/**
 * Parses a scope that allows calling methods of a service. Servers write one
 * method as `rpc:<method>?aud=…` and several as `rpc?lxm=…&lxm=…&aud=…`.
 */
const parseRpcScope = (scope: string): RpcScope | undefined => {
	const [name, query] = scope.split('?');
	const params = new URLSearchParams(query);

	if (name === 'rpc') {
		return { methods: params.getAll('lxm'), audience: params.get('aud') };
	}

	if (name.startsWith('rpc:')) {
		return { methods: [name.slice('rpc:'.length)], audience: params.get('aud') };
	}
};

const CHAT_AUDIENCE = 'did:web:api.bsky.chat#bsky_chat';

/** Whether a granted scope allows calling chat methods on Bluesky's chat service. */
const grantsChat = (scope: string): boolean => {
	const rpc = parseRpcScope(scope);

	return (
		rpc !== undefined &&
		(rpc.audience === '*' || rpc.audience === CHAT_AUDIENCE) &&
		rpc.methods.some((method) => method === '*' || method.startsWith('chat.bsky.'))
	);
};

/**
 * Whether a granted scope string lets the account use Bluesky chat. Servers
 * replace the `include:` scope we request with the permissions in it.
 */
export const hasChatScope = (scope: string): boolean => {
	return scope.split(' ').some((s) => {
		return s === 'transition:chat.bsky' || s.startsWith('include:chat.bsky.') || grantsChat(s);
	});
};

const VIDEO_UPLOAD_METHODS = ['app.bsky.video.getUploadLimits', 'com.atproto.repo.uploadBlob'];

/** Whether a granted scope allows service auth tokens for `method`, for any service. */
const grantsServiceAuth = (scope: string, method: string): boolean => {
	const rpc = parseRpcScope(scope);
	return rpc !== undefined && rpc.audience === '*' && rpc.methods.includes(method);
};

/**
 * Whether a granted scope string lets the account upload videos. Accounts that
 * signed in before those scopes were requested have to sign in again for it.
 */
export const hasVideoScope = (scope: string): boolean => {
	const scopes = scope.split(' ');

	return (
		scopes.includes('transition:generic') ||
		VIDEO_UPLOAD_METHODS.every((method) => scopes.some((s) => grantsServiceAuth(s, method)))
	);
};

/**
 * Whether a granted scope string lets the account send feedback to feeds.
 * Accounts that signed in before it was requested have to sign in again for it.
 */
export const hasFeedFeedbackScope = (scope: string): boolean => {
	return scope.split(' ').some((s) => {
		return s === 'transition:generic' || grantsServiceAuth(s, 'app.bsky.feed.sendInteractions');
	});
};
