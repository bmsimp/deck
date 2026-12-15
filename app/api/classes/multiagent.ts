import { batch, createEffect, createRoot } from 'solid-js';
import { unwrap } from 'solid-js/store';

import { Client, type FetchHandler, type FetchHandlerObject, buildFetchHandler } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import {
	type Session as OAuthSession,
	OAuthUserAgent,
	TokenRefreshError,
	deleteStoredSession,
	getSession,
} from '@atcute/oauth-browser-client';
import {
	PasswordSession,
	type PasswordSessionData,
	type PasswordSessionLoginCredentials,
} from '@atcute/password-session';

import { signal } from '~/utils/signals';
import { createReactiveLocalStorage } from '~/utils/storage';

import { hasChatScope, isOAuthSupported, resolveActor, setupOAuth } from '../oauth';
import { decodeJwt } from '../utils/jwt';

export type MultiagentLoginOptions = PasswordSessionLoginCredentials;

export interface MultiagentProfileData {
	displayName?: string;
	// handle: string;
	avatar?: string;
	indexedAt?: string;
}

interface MultiagentAccountDataBase {
	readonly did: Did;
	profile?: MultiagentProfileData;
}

/** Signed in with an app password (or the main password). */
export interface MultiagentPasswordAccountData extends MultiagentAccountDataBase {
	kind: 'password';
	service: string;
	session: PasswordSessionData;
	scope?: 'limited' | 'privileged';
}

/**
 * Signed in with atproto OAuth. The session itself (tokens, DPoP key) is owned
 * and persisted by `@atcute/oauth-browser-client`, keyed by DID; we only keep
 * what the UI needs synchronously.
 */
export interface MultiagentOAuthAccountData extends MultiagentAccountDataBase {
	kind: 'oauth';
	/** Display only, resolved at sign-in. */
	handle: string;
	/** Whether the granted scopes include Bluesky chat. */
	chat: boolean;
	/** The session could not be refreshed, the user has to sign in again. */
	reauth?: boolean;
}

export type MultiagentAccountData = MultiagentPasswordAccountData | MultiagentOAuthAccountData;

interface MultiagentStorage {
	$version: 4;
	active: Did | undefined;
	accounts: MultiagentAccountData[];
}

interface AtpAccessJwt {
	scope: 'com.atproto.access' | 'com.atproto.appPass' | 'com.atproto.appPassPrivileged' | (string & {});
}

export interface AgentInstance {
	rpc: Client;
}

interface StoredAgent {
	p: Promise<AgentInstance>;
	c: () => void;
}

export class MultiagentError extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = 'MultiagentError';
	}
}

export class Multiagent {
	store: MultiagentStorage;
	services = signal<Labeler[]>([]);

	#agents: Record<Did, StoredAgent> = {};

	constructor(name: string) {
		const store = createReactiveLocalStorage<MultiagentStorage>(name, (version, prev) => {
			if (version === 0) {
				const obj: MultiagentStorage = {
					$version: 4,
					active: undefined,
					accounts: [],
				};

				return obj;
			}

			if (version < 2) {
				const _next = prev as MultiagentStorage;

				for (const account of _next.accounts) {
					(account as MultiagentPasswordAccountData).scope = (account as any).isAppPassword
						? 'limited'
						: undefined;
					delete (account as any).isAppPassword;
				}
			}

			if (version < 3) {
				// @atcute/password-session keeps the authentication service URL within the
				// session data itself, and renamed `status` to `inactiveStatus`.
				const _next = prev as MultiagentStorage;

				for (const account of _next.accounts as MultiagentPasswordAccountData[]) {
					const session = account.session as PasswordSessionData & { status?: string };

					session.service ??= account.service;

					if (session.status !== undefined) {
						session.inactiveStatus = session.status;
						delete session.status;
					}
				}
			}

			if (version < 4) {
				// Accounts gained a `kind`, to tell password sessions apart from OAuth
				// ones. Everything stored before this version is a password session, and
				// is otherwise left exactly as it was.
				const _next = prev as MultiagentStorage;

				for (const account of _next.accounts) {
					(account as MultiagentAccountData).kind ??= 'password';
				}

				_next.$version = 4;
			}

			return prev;
		});

		this.store = store;
	}

	/**
	 * A record of registered accounts
	 */
	get accounts() {
		return this.store.accounts;
	}

	/**
	 * Active UID set as default
	 */
	get active() {
		let value = this.store.active;

		if (value === undefined) {
			const accounts = this.accounts;

			if (accounts.length > 0) {
				value = this.store.active = accounts[0].did;
			}
		}

		return value;
	}
	set active(next: Did | undefined) {
		const accounts = this.store.accounts;
		const index = next ? accounts.findIndex((x) => x.did === next) : -1;

		batch(() => {
			this.store.active = index !== -1 ? next : undefined;

			if (index !== -1) {
				const [acc] = accounts.splice(index, 1);
				accounts.unshift(acc);
			}
		});
	}

	/**
	 * Login with a new account
	 */
	async login(credentials: MultiagentLoginOptions): Promise<Did> {
		const { service } = credentials;
		const state = this.#createSessionState();

		const auth = await PasswordSession.login(credentials, { onUpdate: state.onUpdate });

		try {
			const session = auth.session;
			const did = session.did;

			const sessionJwt = decodeJwt(session.accessJwt) as AtpAccessJwt;
			const scope = sessionJwt.scope;

			let accountScope: MultiagentPasswordAccountData['scope'];
			if (scope === 'com.atproto.appPass') {
				accountScope = 'limited';
			} else if (scope === 'com.atproto.appPassPrivileged') {
				accountScope = 'privileged';
			}

			const $accounts = this.accounts!;
			const existing = $accounts.find((acc) => acc.did === did);

			// An account without a `kind` can only be a password account, e.g. one
			// written by an older version of the app open in another tab.
			if (existing && existing.kind !== 'oauth') {
				batch(() => {
					existing.service = service;
					existing.session = { ...session };
					existing.scope = accountScope;
				});
			} else {
				if (existing) {
					// Switching an OAuth account over to a password session.
					this.#disposeAgent(did);
					signOutOAuth(did);
				}

				this.#upsertAccount({
					kind: 'password',
					did: did,
					service: service,
					session: { ...session },
					scope: accountScope,
					profile: existing?.profile,
				});
			}

			const { rpc, c: cleanup } = this.#createPasswordAgent(auth, state);

			// We already have an agent instance, so let's just use the existing one.
			// The mutation above should have updated the session data.
			if (this.#agents[did]) {
				cleanup();
				return did;
			}

			const instance: AgentInstance = { rpc };
			const stored: StoredAgent = {
				p: Promise.resolve(instance),
				c: cleanup,
			};

			this.#agents[did] = stored;
			return did;
		} catch (err) {
			throw new MultiagentError(`LOGIN_FAILURE`, { cause: err });
		}
	}

	/**
	 * Adds an account from a freshly finalized OAuth session. The session is
	 * already persisted by `@atcute/oauth-browser-client`.
	 */
	async loginOAuth(session: OAuthSession): Promise<Did> {
		const did = session.info.sub;

		let handle: string = did;
		try {
			const actor = await resolveActor(did);
			if (actor.handle !== 'handle.invalid') {
				handle = actor.handle;
			}
		} catch {}

		const $accounts = this.accounts;
		const existing = $accounts.find((acc) => acc.did === did);

		// Whatever agent we had for this account is bound to the old session.
		this.#disposeAgent(did);

		this.#upsertAccount({
			kind: 'oauth',
			did: did,
			handle: handle,
			chat: hasChatScope(session.token.scope),
			reauth: false,
			profile: existing?.profile,
		});

		const agent = new OAuthUserAgent(session);
		const instance: AgentInstance = { rpc: this.#createOAuthClient(agent) };

		this.#agents[did] = { p: Promise.resolve(instance), c: noop };
		return did;
	}

	/**
	 * Log out from account
	 */
	logout(did: Did): void {
		const $accounts = this.accounts;
		const index = $accounts.findIndex((acc) => acc.did === did);

		if (index !== -1) {
			const account = $accounts[index];

			this.#disposeAgent(did);

			if (account.kind === 'oauth') {
				signOutOAuth(did);
			}

			$accounts.splice(index, 1);

			if (this.active === did) {
				this.active = undefined;
			}
		}
	}

	/**
	 * Retrieve an agent associated with an account
	 */
	connect(did: Did): Promise<AgentInstance> {
		if (did in this.#agents) {
			const stored = this.#agents[did];
			return stored.p;
		}

		const $accounts = this.store.accounts;
		const data = $accounts.find((acc) => acc.did === did);

		if (!data) {
			return Promise.reject(new MultiagentError(`INVALID_ACCOUNT`));
		}

		if (data.kind === 'oauth') {
			return this.#connectOAuth(did);
		}

		const state = this.#createSessionState();
		let cleanup: (() => void) | undefined;

		const promise = PasswordSession.resume({ ...unwrap(data.session) }, { onUpdate: state.onUpdate }).then(
			(auth): AgentInstance => {
				const agent = this.#createPasswordAgent(auth, state);

				if (stored.c === noop) {
					// Logged out while we were resuming the session.
					agent.c();
				} else {
					cleanup = agent.c;
				}

				return { rpc: agent.rpc };
			},
			(err) => {
				delete this.#agents[did];
				throw new MultiagentError(`RESUME_FAILURE`, { cause: err });
			},
		);

		const stored: StoredAgent = {
			p: promise,
			c: () => {
				stored.c = noop;
				cleanup?.();
			},
		};

		this.#agents[did] = stored;
		return stored.p;
	}

	#connectOAuth(did: Did): Promise<AgentInstance> {
		const promise = (async (): Promise<AgentInstance> => {
			try {
				setupOAuth();
			} catch (err) {
				throw new MultiagentError(`OAUTH_UNSUPPORTED`, { cause: err });
			}

			let session: OAuthSession;
			try {
				// A stale access token is fine here, the agent refreshes it on the first
				// request that gets rejected.
				session = await getSession(did, { allowStale: true });
			} catch (err) {
				if (err instanceof TokenRefreshError) {
					this.#markReauth(did);
				}

				throw new MultiagentError(`RESUME_FAILURE`, { cause: err });
			}

			const agent = new OAuthUserAgent(session);
			return { rpc: this.#createOAuthClient(agent) };
		})();

		const stored: StoredAgent = { p: promise, c: noop };
		this.#agents[did] = stored;

		promise.catch(() => {
			if (this.#agents[did] === stored) {
				delete this.#agents[did];
			}
		});

		return promise;
	}

	#createOAuthClient(agent: OAuthUserAgent): Client {
		const did = agent.sub;

		const handler: FetchHandler = async (pathname, init) => {
			const response = await agent.handle(pathname, init);

			// The agent refreshes and retries on its own. If the response is still an
			// invalid token, find out whether the session itself is gone.
			if (isInvalidTokenResponse(response)) {
				try {
					await getSession(did, { staleAccessToken: agent.session.token.access });
				} catch (err) {
					if (err instanceof TokenRefreshError) {
						this.#markReauth(did);
					}
				}
			}

			return response;
		};

		return new Client({
			handler: attachLabelerHeaders(handler, () => this.services.value),
		});
	}

	#markReauth(did: Did) {
		const account = this.accounts.find((acc) => acc.did === did);

		if (account?.kind === 'oauth' && !account.reauth) {
			account.reauth = true;
		}

		// Let the next connection attempt start over, after the user signs in again.
		this.#disposeAgent(did);
	}

	#disposeAgent(did: Did) {
		if (did in this.#agents) {
			this.#agents[did].c();
			delete this.#agents[did];
		}
	}

	#upsertAccount(next: MultiagentAccountData) {
		const $accounts = this.accounts;
		const index = $accounts.findIndex((acc) => acc.did === next.did);

		if (index !== -1) {
			$accounts[index] = next;
		} else {
			$accounts.push(next);
		}
	}

	#createSessionState() {
		const $accounts = this.store.accounts!;

		const state = {
			ignore: false,
			onUpdate(session: PasswordSessionData) {
				const did = session.did;
				const existing = $accounts.find((acc) => acc.did === did);

				if (existing && existing.kind !== 'oauth') {
					state.ignore = true;
					batch(() => Object.assign(existing.session, session));
					state.ignore = false;
				}
			},
		};

		return state;
	}

	#createPasswordAgent(auth: PasswordSession, state: { ignore: boolean }) {
		const $accounts = this.store.accounts!;

		const rpc = new Client({
			handler: attachLabelerHeaders(auth, () => this.services.value),
		});

		return {
			rpc: rpc,
			c: createRoot((dispose) => {
				createEffect(() => {
					const actual = !auth.destroyed ? auth.session : undefined;

					const did = actual?.did;
					const existing = $accounts.find((acc) => did && acc.did === did);

					if (!state.ignore && existing && existing.kind !== 'oauth') {
						const expected = existing.session;

						if (actual!.accessJwt !== expected.accessJwt || actual!.refreshJwt !== expected.refreshJwt) {
							actual!.accessJwt = expected.accessJwt;
							actual!.refreshJwt = expected.refreshJwt;
						}
					}
				});

				return dispose;
			}),
		};
	}
}

const noop = () => {};

/** Revokes and forgets the OAuth session for an account. Never throws. */
const signOutOAuth = async (did: Did): Promise<void> => {
	if (!isOAuthSupported()) {
		// Without Web Locks there can't be a session to clean up.
		return;
	}

	setupOAuth();

	try {
		const session = await getSession(did, { allowStale: true });
		const agent = new OAuthUserAgent(session);
		await agent.signOut();
	} catch {
		deleteStoredSession(did);
	}
};

const isInvalidTokenResponse = (response: Response): boolean => {
	if (response.status !== 401) {
		return false;
	}

	const auth = response.headers.get('www-authenticate');
	return auth !== null && auth.includes('error="invalid_token"');
};

interface Labeler {
	did: Did;
	redact?: boolean;
}

const attachLabelerHeaders = (
	handler: FetchHandler | FetchHandlerObject,
	labelers: () => Labeler[],
): FetchHandler => {
	const next = buildFetchHandler(handler);

	return (pathname, init) => {
		const headers = new Headers(init.headers);

		if (!headers.has('atproto-accept-labelers')) {
			headers.set(
				'atproto-accept-labelers',
				labelers()
					.map((labeler) => labeler.did + (labeler.redact ? `;redact` : ``))
					.join(', '),
			);
		}

		return next(pathname, { ...init, headers });
	};
};
