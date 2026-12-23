# The live site is a confidential OAuth client

Bluesky ends a public OAuth client's sessions after 2 weeks, so every account had to sign in again every 14 days, however much it was used. The live site (`atmosdeck.app`; `deck.rhinoautomator.com` before bmsimp/deck#180) is now a confidential client: its Cloudflare Worker holds a private key, and signs a client assertion for each request the app makes to an authorization server (sign-in, code exchange, refresh and sign-out). Sessions then last up to 2 years, if each is refreshed at least every 3 months.

The key is one Worker secret, `OAUTH_PRIVATE_KEY`. The Worker publishes its public half at `/oauth/jwks.json`, and signs at `/oauth/client-assertion` for any page on the live site that proves it holds the request's DPoP key. Tokens and sessions stay in the browser. The `dev` preview and local development stay public clients with no key.

## Considered options

- **Stay a public client.** Rejected: signing in every 2 weeks on every account is the main complaint it solves.
- **Move sessions to the server (a full backend for frontend).** Rejected: the Worker would have to store every account's tokens, and deck has no storage or accounts of its own.
- **Several keys at once, so one can be replaced without signing anyone out.** Rejected for now: one key is simpler, and replacing it should be rare.
- **Confidential on the `dev` preview too.** Rejected: it would need its own key and secret, for a site that only Brian uses to test.

## Consequences

- **It's a one-way door.** Bluesky binds a session to the key the first time it's refreshed with an assertion. If the live site goes back to being a public client, or rolls back to a build from before this, every account that has refreshed since is signed out on its next refresh.
- **Replacing the key signs every account out once**, for the same reason. Keep the key safe rather than rotating it.
- **Changing the live site's domain signs every account out once**, even with the same key. The `client_id` is a URL on the domain, so a new domain is a new client, and sessions belong to the client that made them. The move to `atmosdeck.app` (bmsimp/deck#180) did this on purpose, with no period of sign-in on both domains, because Brian was the only user.
- Without the secret, or with a broken one, nobody can sign in or refresh. Sessions aren't lost: a refresh that can't get an assertion fails before the server sees it, and works again once the key is back. A deploy without the secret fails and leaves the old version live (`secrets.required` in `app/wrangler.jsonc`).
- Anyone using the app can get assertions signed, as anyone can sign in today. The check that requests come from the live site only stops other web pages: any program can send the same header. Assertions are short-lived, bound to the requester's DPoP key, and name the server they're for.
- Sign-out needs a small patch to `@atcute/oauth-browser-client`, which doesn't send an assertion to the revocation endpoint (`patches/`).
