// Runs the previous build's account and settings code (trunk before OAuth,
// aliased as `~`) against the localStorage the new build left behind.
import {
	getAccountData,
	getAccountHandle,
	getPrivilegedAccounts,
	multiagent,
	renderAccountName,
} from '~/api/globals/agent';
import { formatQueryError } from '~/api/utils/misc';

import { preferences } from '~/desktop/globals/settings';

import { OAUTH_DID, PASSWORD_DID, dumpStorage, installFetchStub } from './fixtures';

const requests = installFetchStub();

console.log(
	`old build: loaded ${multiagent.accounts.length} account(s): ${multiagent.accounts.map((a) => `${a.did} @${a.session.handle}`).join(', ')}`,
);
console.log(
	`old build: active = ${multiagent.active} -> getAccountHandle = ${getAccountHandle(multiagent.active!)}`,
);
console.log(`old build: renderAccountName = ${multiagent.accounts.map(renderAccountName).join(', ')}`);
console.log(
	`old build: privileged (DM) accounts = ${getPrivilegedAccounts()
		.map((a) => a.did)
		.join(', ')}`,
);
console.log(`old build: getAccountData(OAuth DID) = ${getAccountData(OAUTH_DID)}`);

// Every column: what Pane.tsx's header shows, and what each pane query gets
// from multiagent.connect(pane.uid).
for (const deck of preferences.decks) {
	for (const pane of deck.panes) {
		const data = multiagent.accounts.find((acc) => acc.did === pane.uid);
		const header = data ? '@' + data.session.handle : 'N/A';

		let result: string;
		try {
			await multiagent.connect(pane.uid);
			result = 'connected';
		} catch (err) {
			result = `rejected, shown as "${formatQueryError(err)}"`;
		}

		console.log(`old build: column ${pane.type} uid=${pane.uid}: header "${header}", connect ${result}`);
	}
}

// The password account still works: resume its session and make a request.
const { rpc } = await multiagent.connect(PASSWORD_DID);
const res = await rpc.get('app.bsky.actor.getProfile', { params: { actor: PASSWORD_DID } });
console.log(`old build: password account getProfile ok=${res.ok}`);
for (const line of requests) {
	console.log(`  fetch ${line}`);
}

if (process.argv[2] === 'switch') {
	// The user keeps using the old build and makes the password account primary.
	multiagent.active = PASSWORD_DID;
	console.log(`old build: set active = ${multiagent.active}`);
}

console.log(`localStorage after the old build:`);
dumpStorage();
