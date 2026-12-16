// Runs this branch's account and settings code, and leaves localStorage the
// way a user would after signing in with both kinds of account.
import { multiagent } from '~/api/globals/agent';

import { preferences } from '~/desktop/globals/settings';

import { createStarterDeck } from '~/desktop/lib/settings/onboarding';

import { OAUTH_DID, PASSWORD_DID, dumpStorage, oauthAccount, passwordAccount } from './fixtures';

const phase = process.argv[2];

if (phase === 'seed') {
	// What login() and loginOAuth() record, without the network round trips.
	multiagent.store.accounts.push({ kind: 'password', ...passwordAccount });
	multiagent.store.accounts.push({ kind: 'oauth', ...oauthAccount });
	multiagent.active = OAUTH_DID;

	// A starter deck whose columns are bound to the OAuth account.
	preferences.decks.push(createStarterDeck(OAUTH_DID));
	preferences.onboarding = false;

	// atcute's own session storage, which older builds never read.
	localStorage.setItem(`atcute-oauth:session:${OAUTH_DID}`, '{"(DPoP key and tokens)":"…"}');

	console.log(`new build: accounts = ${multiagent.accounts.map((a) => `${a.kind}:${a.did}`).join(', ')}`);
	console.log(`new build: active = ${multiagent.active}`);
} else {
	console.log(
		`new build reloaded: accounts = ${multiagent.accounts.map((a) => `${a.kind}:${a.did}`).join(', ')}`,
	);
	console.log(`new build reloaded: active = ${multiagent.active}`);
}

console.log(`localStorage after the new build:`);
dumpStorage();
void PASSWORD_DID;
