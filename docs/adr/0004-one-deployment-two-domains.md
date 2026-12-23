# One deployment serves both domains, with an OAuth client for each

The app is moving from `deck.rhinoautomator.com` to `atmosdeck.app` (bmsimp/deck#180). An OAuth `client_id` is a URL on the app's own domain, and a session belongs to the client that started it. While both domains are up, the one Worker serves the same files on both, and the app picks its client by the domain it's open on. The client at `atmosdeck.app` has its metadata at `/oauth/client-metadata.json`; the old one keeps `/oauth-client-metadata.json`, unchanged. Both sign with the same key.

## Considered options

- **Use the old client on the new domain.** Rejected: authorization servers require a web client's redirect address to be listed in its metadata, and the old domain would then have to stay up for good.
- **The same metadata path on both domains.** Rejected: static files can't differ by domain, so the Worker would have to answer for the metadata. If it failed, nobody could sign in or refresh. Two static files have no such failure.
- **A second Worker for the new domain.** Rejected: two builds and two secrets to keep the same, for no gain.

## Consequences

- Every account signs in once more on the new domain.
- **Neither `client_id` can change**, path included, without signing out everyone who uses it.
- The old domain, its metadata file and its two OAuth paths have to stay up until people have moved. Without them, nobody still there can refresh a session.
- Each file is reachable on both domains. That does no harm: a client is identified by the full address inside it.
