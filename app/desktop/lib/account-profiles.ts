import type { Did } from '@atcute/lexicons';

import type { MultiagentAccountData } from '~/api/classes/multiagent';

/**
 * Fetches each signed-in account's own profile once per session, so the
 * avatar and display name stored on the account are filled in and current.
 *
 * Fetching your own profile is what writes `account.profile`. Password sign-in
 * did that right after login, OAuth sign-in didn't, so OAuth accounts showed
 * the default avatar in the composer and account pickers.
 *
 * Accounts that have to sign in again are skipped. A failed fetch is retried
 * the next time the refresher runs.
 */
export const createAccountProfileRefresher = (fetchOwnProfile: (did: Did) => Promise<unknown>) => {
	const requested = new Set<Did>();

	return (accounts: readonly MultiagentAccountData[]): void => {
		for (const account of accounts) {
			const did = account.did;

			if (requested.has(did) || (account.kind === 'oauth' && account.reauth)) {
				continue;
			}

			requested.add(did);
			fetchOwnProfile(did).catch(() => requested.delete(did));
		}
	};
};
