import { batch, createEffect, createRoot } from 'solid-js';
import { unwrap } from 'solid-js/store';

import { Client, type FetchHandler, type FetchHandlerObject, buildFetchHandler } from '@atcute/client';
import type { Did } from '@atcute/lexicons';
import {
	PasswordSession,
	type PasswordSessionData,
	type PasswordSessionLoginCredentials,
} from '@atcute/password-session';

import { signal } from '~/utils/signals';
import { createReactiveLocalStorage } from '~/utils/storage';

import { decodeJwt } from '../utils/jwt';

export type MultiagentLoginOptions = PasswordSessionLoginCredentials;

export interface MultiagentProfileData {
	displayName?: string;
	// handle: string;
	avatar?: string;
	indexedAt?: string;
}

export interface MultiagentAccountData {
	readonly did: Did;
	service: string;
	session: PasswordSessionData;
	scope?: 'limited' | 'privileged';
	profile?: MultiagentProfileData;
}

interface MultiagentStorage {
	$version: 3;
	active: Did | undefined;
	accounts: MultiagentAccountData[];
}

interface AtpAccessJwt {
	scope: 'com.atproto.access' | 'com.atproto.appPass' | 'com.atproto.appPassPrivileged' | (string & {});
}

export interface AgentInstance {
	rpc: Client;
	auth: PasswordSession;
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
					$version: 3,
					active: undefined,
					accounts: [],
				};

				return obj;
			}

			if (version < 2) {
				const _next = prev as MultiagentStorage;

				for (const account of _next.accounts) {
					account.scope = (account as any).isAppPassword ? 'limited' : undefined;
					delete (account as any).isAppPassword;
				}
			}

			if (version < 3) {
				// @atcute/password-session keeps the authentication service URL within the
				// session data itself, and renamed `status` to `inactiveStatus`.
				const _next = prev as MultiagentStorage;

				for (const account of _next.accounts) {
					const session = account.session as PasswordSessionData & { status?: string };

					session.service ??= account.service;

					if (session.status !== undefined) {
						session.inactiveStatus = session.status;
						delete session.status;
					}
				}

				_next.$version = 3;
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

			let accountScope: MultiagentAccountData['scope'];
			if (scope === 'com.atproto.appPass') {
				accountScope = 'limited';
			} else if (scope === 'com.atproto.appPassPrivileged') {
				accountScope = 'privileged';
			}

			batch(() => {
				const $accounts = this.accounts!;
				const existing = $accounts.find((acc) => acc.did === did);

				if (existing) {
					existing.service = service;
					existing.session = { ...session };
					existing.scope = accountScope;
				} else {
					$accounts.push({
						did: did,
						service: service,
						session: { ...session },
						scope: accountScope,
					});
				}
			});

			const { rpc, c: cleanup } = this.#createAgent(auth, state);

			// We already have an agent instance, so let's just use the existing one.
			// The mutation above should have updated the session data.
			if (this.#agents[did]) {
				cleanup();
				return did;
			}

			const instance: AgentInstance = { rpc, auth };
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
	 * Log out from account
	 */
	logout(did: Did): void {
		const $accounts = this.accounts;
		const index = $accounts.findIndex((acc) => acc.did === did);

		if (index !== -1) {
			if (did in this.#agents) {
				this.#agents[did].c();
				delete this.#agents[did];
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

		const state = this.#createSessionState();
		let cleanup: (() => void) | undefined;

		const promise = PasswordSession.resume({ ...unwrap(data.session) }, { onUpdate: state.onUpdate }).then(
			(auth): AgentInstance => {
				const agent = this.#createAgent(auth, state);

				if (stored.c === noop) {
					// Logged out while we were resuming the session.
					agent.c();
				} else {
					cleanup = agent.c;
				}

				return { rpc: agent.rpc, auth };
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

	#createSessionState() {
		const $accounts = this.store.accounts!;

		const state = {
			ignore: false,
			onUpdate(session: PasswordSessionData) {
				const did = session.did;
				const existing = $accounts.find((acc) => acc.did === did);

				if (existing) {
					state.ignore = true;
					batch(() => Object.assign(existing.session, session));
					state.ignore = false;
				}
			},
		};

		return state;
	}

	#createAgent(auth: PasswordSession, state: { ignore: boolean }) {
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

					if (!state.ignore && existing) {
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
