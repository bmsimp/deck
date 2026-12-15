// Shared fixtures for the rollback check. Not imported by the app.

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = (payload: Record<string, unknown>) => `${b64({ alg: 'ES256K' })}.${b64(payload)}.sig`;

export const PASSWORD_DID = 'did:plc:passwordaccountaaaaaaaaa';
export const OAUTH_DID = 'did:plc:oauthaccountbbbbbbbbbbbbb';

const exp = Math.floor(Date.now() / 1000) + 3600;

/** What `multiagent.login()` stores for an app-password account. */
export const passwordAccount = {
	did: PASSWORD_DID,
	service: 'https://bsky.social',
	scope: 'privileged' as const,
	profile: { displayName: 'Password Person' },
	session: {
		service: 'https://bsky.social',
		did: PASSWORD_DID,
		handle: 'password.example.com',
		accessJwt: jwt({ scope: 'com.atproto.appPassPrivileged', sub: PASSWORD_DID, exp }),
		refreshJwt: jwt({ scope: 'com.atproto.refresh', sub: PASSWORD_DID, exp: exp + 86400 }),
		active: true,
	},
};

/** What `multiagent.loginOAuth()` stores for an OAuth account. */
export const oauthAccount = {
	did: OAUTH_DID,
	handle: 'oauth.example.com',
	chat: true,
	reauth: false,
	profile: { displayName: 'OAuth Person' },
};

/** Stands in for the network; records each request's URL and auth header. */
export const installFetchStub = () => {
	const requests: string[] = [];

	globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
		const request = new Request(input, init);
		const url = new URL(request.url);
		requests.push(
			`${request.method} ${url.origin}${url.pathname} auth=${request.headers.get('authorization')?.slice(0, 12) ?? 'none'}...`,
		);

		const body =
			url.pathname === '/xrpc/com.atproto.server.getSession'
				? { did: PASSWORD_DID, handle: 'password.example.com', active: true }
				: { did: PASSWORD_DID, handle: 'password.example.com' };

		return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
	}) as typeof fetch;

	return requests;
};

export const dumpStorage = () => {
	const keys: string[] = [];
	for (let i = 0; i < localStorage.length; i++) {
		keys.push(localStorage.key(i)!);
	}

	for (const key of keys.sort()) {
		if (key === 'rantai_prefs') {
			const prefs = JSON.parse(localStorage.getItem(key)!);
			const panes = prefs.decks.flatMap((d: any) => d.panes.map((p: any) => `${p.type}:${p.uid}`));
			console.log(`  ${key}: (preferences) panes = ${JSON.stringify(panes)}`);
		} else {
			console.log(
				`  ${key}: ${localStorage.getItem(key)!.replace(/"(accessJwt|refreshJwt)":"[^"]+"/g, '"$1":"…"')}`,
			);
		}
	}
};
