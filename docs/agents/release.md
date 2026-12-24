# Releasing `dev` to `trunk`

Merging a release into `trunk` deploys it to `atmosdeck.app`. An agent can prepare a release; Brian decides when it merges (`docs/agents/merge-policy.md`).

## 1. Open the release PR

```sh
git fetch origin
git log --first-parent --oneline origin/trunk..origin/dev   # what would ship
gh pr create --repo bmsimp/deck --base trunk --head dev --title "release: YYYY-MM-DD"
```

In the body, list each merged PR in plain words, and call out anything Brian should try by hand: sign-in, stored data, anything visual. Later merges to `dev` join an open release PR, so update the list, or hold merges until it ships.

## 2. Check it

- `ci` is green on the release PR.
- The `dev` preview loads. Its link is in Cloudflare's comment on the PR. Sign-in with Bluesky works there, so Brian can try the release with a signed-in account. The preview keeps its own accounts, decks and settings, separate from the live site's, but it acts on the real Bluesky account: posts made there are real. Sign-in doesn't work on other branches' previews.

## 3. Merge it

Use a merge commit. Never squash or rebase a release: `trunk` and `dev` would stop sharing history, and later releases would show old changes as new or conflict.

```sh
gh pr merge <n> --repo bmsimp/deck --merge --match-head-commit <sha>
```

`dev` is protected against deletion, so it survives the merge even though GitHub deletes other merged branches.

## 4. Confirm it's live

Check that CI on `trunk` and the Cloudflare production build succeeded, then load the site. Installed copies show the update button once the new version is ready.

## If a release is bad

Roll back to the previous version in the Cloudflare dashboard (Workers > `deck` > Deployments). That is quickest, but the next push to `trunk` deploys over it. Then fix `dev` and release again, or revert the release on `trunk` with a PR. After reverting on `trunk`, revert that revert on `dev` before the next release, or the reverted changes won't ship again.

**Never roll back past the first release that made the live site a confidential OAuth client** (the release that includes bmsimp/deck#43). Older builds are public clients, and every account that has refreshed its session since would be signed out on its next refresh. Rolling back to a later release is fine, except past the move to `atmosdeck.app`: see below. See `docs/adr/0003-confidential-oauth-client.md`.

**Rolling back past the release that moved the live site to `atmosdeck.app`** (bmsimp/deck#180) makes `deck.rhinoautomator.com` the OAuth client again, and that domain is no longer attached (bmsimp/deck#183). Nobody can sign in or refresh anywhere until the move is released again, and accounts signed in on `atmosdeck.app` may have to sign in again.

## Hotfixes

For something broken in production that can't wait for what's on `dev`: branch from `trunk` with a name starting `hotfix/`, open a PR to `trunk`, and Brian merges it. Then bring it back with a PR from `trunk` to `dev`.
