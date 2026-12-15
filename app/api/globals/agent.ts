import { Client, simpleFetchHandler } from '@atcute/client';
import type { Did } from '@atcute/lexicons';

import { Multiagent, type MultiagentAccountData } from '../classes/multiagent';

export const multiagent = new Multiagent('accs');

export const publicAppView = new Client({ handler: simpleFetchHandler({ service: 'https://api.bsky.app' }) });

export const getAccountData = (uid: Did | undefined): MultiagentAccountData | undefined => {
	return uid !== undefined ? multiagent.accounts.find((acc) => acc.did === uid) : undefined;
};

export const renderAccountHandle = (account: MultiagentAccountData) => {
	// const handle = account.profile?.handle;
	// return handle && handle !== 'handle.invalid' ? handle : account.session.handle;

	return account.kind === 'oauth' ? account.handle : account.session.handle;
};

export const renderAccountName = (account: MultiagentAccountData) => {
	return account.profile?.displayName || `@` + renderAccountHandle(account);
};

export const getAccountHandle = (uid: Did): string | null => {
	const account = getAccountData(uid);

	if (account) {
		return renderAccountHandle(account);
	}

	return null;
};

export const getPrivilegedAccounts = () => {
	return multiagent.accounts.filter(isAccountPrivileged);
};

/** Whether the account can use Bluesky chat (DMs). */
export const isAccountPrivileged = (account: MultiagentAccountData) => {
	if (account.kind === 'oauth') {
		return account.chat;
	}

	return account.scope === undefined || account.scope === 'privileged';
};
