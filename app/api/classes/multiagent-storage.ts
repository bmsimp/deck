import type { Did } from '@atcute/lexicons';
import type { PasswordSessionData } from '@atcute/password-session';

import type {
	MultiagentAccountData,
	MultiagentOAuthAccountData,
	MultiagentPasswordAccountData,
} from './multiagent';

/**
 * How accounts are persisted, split over two localStorage keys so that a build
 * from before OAuth (which only knows the first key) still loads if this one is
 * rolled back:
 *
 * - `<name>` (`accs`) keeps exactly the version 3 format that build reads:
 *   password accounts only, and an `active` DID that is one of them.
 * - `<name>-oauth` (`accs-oauth`) holds OAuth accounts, the real active
 *   account, and the account order. Older builds never read it.
 *
 * OAuth sessions themselves live in `@atcute/oauth-browser-client`'s own keys.
 */

/** The `accs` format, unchanged since version 3. */
export interface PasswordAccountsStorage {
	$version: 3;
	active: Did | undefined;
	accounts: Omit<MultiagentPasswordAccountData, 'kind'>[];
}

/** The `accs-oauth` format. */
export interface OAuthAccountsStorage {
	$version: 1;
	/** The active account, when it's an OAuth account. */
	active: Did | undefined;
	/** Order of all accounts, password and OAuth. */
	order: Did[];
	accounts: Omit<MultiagentOAuthAccountData, 'kind'>[];
}

/** The in-memory account state. */
export interface MultiagentState {
	active: Did | undefined;
	accounts: MultiagentAccountData[];
}

export const getOAuthStorageKey = (name: string) => `${name}-oauth`;

const parseJson = (raw: string | null): any => {
	if (raw === null) {
		return null;
	}

	try {
		return JSON.parse(raw);
	} catch {
		return null;
	}
};

/** Upgrades `accs` data written by older builds to version 3. */
const migratePasswordAccounts = (persisted: any): PasswordAccountsStorage => {
	const version: number = (persisted != null && persisted.$version) || 0;

	if (version === 0) {
		return { $version: 3, active: undefined, accounts: [] };
	}

	const prev = persisted as PasswordAccountsStorage;

	if (version < 2) {
		for (const account of prev.accounts) {
			account.scope = (account as any).isAppPassword ? 'limited' : undefined;
			delete (account as any).isAppPassword;
		}
	}

	if (version < 3) {
		// @atcute/password-session keeps the authentication service URL within the
		// session data itself, and renamed `status` to `inactiveStatus`.
		for (const account of prev.accounts) {
			const session = account.session as PasswordSessionData & { status?: string };

			session.service ??= account.service;

			if (session.status !== undefined) {
				session.inactiveStatus = session.status;
				delete session.status;
			}
		}

		prev.$version = 3;
	}

	return prev;
};

/** Reads the account state from the raw values of both storage keys. */
export const loadAccountState = (rawPassword: string | null, rawOAuth: string | null): MultiagentState => {
	const password = migratePasswordAccounts(parseJson(rawPassword));

	const oauthData = parseJson(rawOAuth) as OAuthAccountsStorage | null;
	const oauth: OAuthAccountsStorage =
		oauthData && oauthData.$version === 1
			? oauthData
			: { $version: 1, active: undefined, order: [], accounts: [] };

	const accounts: MultiagentAccountData[] = [];
	const seen = new Set<Did>();

	for (const raw of password.accounts as (
		| MultiagentAccountData
		| PasswordAccountsStorage['accounts'][number]
	)[]) {
		// A pre-release build of the OAuth change kept OAuth accounts in `accs` as
		// version 4, tagged with `kind: 'oauth'`.
		if ('kind' in raw && raw.kind === 'oauth') {
			if (!oauth.accounts.some((acc) => acc.did === raw.did)) {
				oauth.accounts.push(raw);
			}

			continue;
		}

		accounts.push({ ...(raw as Omit<MultiagentPasswordAccountData, 'kind'>), kind: 'password' });
		seen.add(raw.did);
	}

	for (const raw of oauth.accounts) {
		// If an older build added the same account with a password while this one
		// was rolled back, that password session is the newer one.
		if (seen.has(raw.did)) {
			continue;
		}

		accounts.push({ ...raw, kind: 'oauth' });
		seen.add(raw.did);
	}

	// Accounts missing from `order` (added by an older build) go last.
	const position = (did: Did) => {
		const index = oauth.order.indexOf(did);
		return index === -1 ? Infinity : index;
	};

	accounts.sort((a, b) => position(a.did) - position(b.did));

	let active: Did | undefined;
	if (
		oauth.active !== undefined &&
		accounts.some((acc) => acc.did === oauth.active && acc.kind === 'oauth')
	) {
		active = oauth.active;
	} else if (password.active !== undefined && seen.has(password.active)) {
		active = password.active;
	}

	return { active, accounts };
};

/**
 * Serializes the account state into the raw values of both storage keys. The
 * OAuth key is `null` when there's nothing to keep in it.
 */
export const serializeAccountState = (state: MultiagentState): { password: string; oauth: string | null } => {
	const active = state.active;

	const passwordAccounts: PasswordAccountsStorage['accounts'] = [];
	const oauthAccounts: OAuthAccountsStorage['accounts'] = [];

	let activeKind: MultiagentAccountData['kind'] | undefined;

	for (const account of state.accounts) {
		const { kind, ...rest } = account;

		if (account.did === active) {
			activeKind = kind;
		}

		if (kind === 'oauth') {
			oauthAccounts.push(rest as OAuthAccountsStorage['accounts'][number]);
		} else {
			passwordAccounts.push(rest as PasswordAccountsStorage['accounts'][number]);
		}
	}

	const password: PasswordAccountsStorage = {
		$version: 3,
		// Older builds look this DID up among their (password) accounts.
		active: activeKind === 'password' ? active : passwordAccounts[0]?.did,
		accounts: passwordAccounts,
	};

	let oauth: OAuthAccountsStorage | null = null;
	if (oauthAccounts.length > 0) {
		oauth = {
			$version: 1,
			active: activeKind === 'oauth' ? active : undefined,
			order: state.accounts.map((acc) => acc.did),
			accounts: oauthAccounts,
		};
	}

	return {
		password: JSON.stringify(password),
		oauth: oauth && JSON.stringify(oauth),
	};
};
