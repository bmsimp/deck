# Handoff: deploy the deck fork as a Cloudflare Worker

Tracking issue: bmsimp/deck#44.

## Goal

Host Atmosdeck, a fork of Skeetdeck (`bmsimp/deck`), as a **Cloudflare Worker with static assets**, not a Cloudflare Pages project, at **`https://deck.rhinoautomator.com`**. Free plan only. Cloudflare's GitHub integration (**Workers Builds**) builds and deploys on push. GitHub holds no Cloudflare secrets.

Done means: the Worker serves the built app, reloading a deep link like `/some/path` returns the app instead of a 404, and Brian can sign in and use a deck.

## Status (2026-12-15)

Landed in the PR for #44 (branch `chore/cloudflare-worker`):

- `app/wrangler.jsonc`: Worker named **`deck`**, assets only at first (no `main`; since #43 it has a small script, see [OAuth signing key](#oauth-signing-key)), `assets.directory` `./desktop/dist`, `not_found_handling` `single-page-application`, `compatibility_date` `2026-12-15`, custom domain route `deck.rhinoautomator.com`, `workers_dev: false`, `preview_urls: true`, and an empty `previews` block (added in #47 for `wrangler preview`; see step 3).
- `app/scripts/workers-build.sh`: the Workers Builds build command. It enables Corepack, runs `pnpm install --frozen-lockfile` at the repo root (the workspace root, where `pnpm-lock.yaml` and `packageManager` live), then runs `build-prod.sh`. It doesn't rely on Cloudflare's automatic install (see step 2).
- `app/scripts/build-prod.sh`: the production build. It fills `VITE_GIT_COMMIT` and `VITE_GIT_BRANCH` from `WORKERS_CI_COMMIT_SHA` and `WORKERS_CI_BRANCH` (injected by Workers Builds), falling back to git locally.
- `app/scripts/publish-prod.sh`: manual deploy (`build-prod.sh`, then `wrangler deploy`). Workers Builds is the normal path; this is a fallback.
- Deleted `app/desktop/public/_routes.json` (Pages-only) and `.forgejo/workflows/publish.yml` (Pages deploy for the dead Codeberg repo). GitHub Actions `ci` stays as the typecheck and build check.
- `VITE_GIT_SOURCE` in `app/desktop/.env` now points at `https://github.com/bmsimp/deck`. The app is called "Atmosdeck"; the Worker, repository and domain keep "deck".
- No `_headers` file. The defaults are correct (see below).

Verified locally in `node:22-bookworm` with pnpm 9.2.0 (corepack) and wrangler 4.46.0:

- `pnpm install --frozen-lockfile`, `pnpm -C app lint` and `bash scripts/build-prod.sh` succeed.
- From a fresh `node:22-bookworm` container (no pnpm on `PATH`, no `node_modules`), `cd app && bash scripts/workers-build.sh` prints `node v22.24.0; pnpm 9.2.0`, installs and builds. `npx wrangler deploy --dry-run` then succeeds. The build has 449 files (with source maps), well under the free plan's 20,000-file limit.
- `npx wrangler deploy --dry-run` in `app/` succeeds.
- `npx wrangler dev` serves, all with `Cache-Control: public, max-age=0, must-revalidate` and an ETag:
  - `/` and `/some/deep/path`: 200 `text/html` (`index.html`)
  - `/sw.js`: 200 `text/javascript`
  - `/manifest.webmanifest`: 200 `application/manifest+json`
  - a test `/oauth-client-metadata.json`: 200 `application/json`
  - `/missing.json`: 200 `text/html` (the SPA fallback answers any unmatched path, so a missing JSON file looks like a success; check the content type)

Re-verified for #47 with wrangler 4.173.1 in the same image: frozen install, `lint`, `build-prod.sh` and `npx wrangler deploy --dry-run` succeed. `npx wrangler preview --help` lists the command. Without credentials, `npx wrangler preview` stops at the `CLOUDFLARE_API_TOKEN` check, which runs before the `previews` block check. Wrangler's own config reader returns `previews: {}` for `app/wrangler.jsonc` with no warnings, and the `previews` check passes on exactly that.

Not done yet (Brian): connect Workers Builds in the dashboard, first deploy, post-deploy checks. Both are below.

## Dashboard checklist (Brian)

Do this after the PR merges into `trunk`. Never paste a Cloudflare token anywhere; Workers Builds creates and keeps its own.

### 1. Check the hostname is free

Cloudflare dashboard, zone **rhinoautomator.com**, **DNS** > **Records**. If a record named `deck` exists (CNAME, A or AAAA), delete it. Cloudflare can't create a Custom Domain on a hostname that already has a CNAME. The first deploy creates the DNS record and certificate itself.

### 2. Create the Worker from the repo

**Workers & Pages** > **Create application** > **Import a repository** (GitHub). If the Cloudflare GitHub app isn't installed yet, install it on the `bmsimp` account with access to `bmsimp/deck` only.

| Field                          | Value                                                                    |
| ------------------------------ | ------------------------------------------------------------------------ |
| Git repository                 | `bmsimp/deck`                                                            |
| Project / Worker name          | `deck` (must equal `name` in `app/wrangler.jsonc`, or every build fails) |
| Production branch (Git branch) | `trunk`                                                                  |
| Root directory                 | `app` (not `/`; the first production build failed with `/`)              |
| Build command                  | `bash scripts/workers-build.sh`                                          |
| Deploy command                 | `npx wrangler deploy`                                                    |
| API token                      | leave the default (Cloudflare creates one)                               |

If **Settings** > **Build** says "Configured API token unavailable", hard-refresh the page (Ctrl+Shift+R) before replacing the token. The message can come from a stale page while the token is still fine.

Build variables (**Build variables and secrets**):

| Name                      | Value  | Why                                                                            |
| ------------------------- | ------ | ------------------------------------------------------------------------------ |
| `NODE_VERSION`            | `22`   | Matches GitHub CI. The image default is Node 24.                               |
| `SKIP_DEPENDENCY_INSTALL` | `true` | Turns off Cloudflare's automatic install; `workers-build.sh` installs instead. |

Don't set `PNPM_VERSION`. Corepack reads `packageManager` (`pnpm@9.2.0`) from the repo-root `package.json`, which wins over `PNPM_VERSION`. Don't set `VITE_*` variables either; `app/desktop/.env` and `build-prod.sh` cover them. The exception is `VITE_KLIPY_KEY`, which turns on the GIF picker. Without it the picker is hidden. Don't set it for production until KLIPY has approved the key (#21).

Why `SKIP_DEPENDENCY_INSTALL`: the [build image docs](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/) say Workers Builds reads `packageManager` from the root directory's `package.json` and also from the repo top level when the root directory is a subfolder. They also say "the lockfile in your repository still determines which package manager installs your dependencies". They don't say which directory the automatic install runs in, or whether lockfile detection looks above the root directory. Our `pnpm-lock.yaml` and `pnpm-workspace.yaml` are only at the repo root, and `app/` has neither. The same page documents `SKIP_DEPENDENCY_INSTALL` (`1` or `true`) "to disable automatic dependency installation and run a custom install command instead". So the build command does its own install at the repo root. That covers the `packages/*` workspace builds and `patches/`.

Click **Save and Deploy** (or **Deploy**).

### 3. Non-production branches (Worker Previews)

Worker **deck** > **Settings** > **Build** > **Branch control**:

- Production branch: `trunk`.
- Tick **Enable Preview Builds** (older dashboards say **Enable non-production branch builds**).
- Preview command: the default **`npx wrangler preview`**. Keep the default, without `@latest`: Workers Builds runs the wrangler pinned in `app/package.json` (^4.173.1 since #47), and `wrangler preview` needs 4.135.0 or later.
- If the Worker was connected to Builds before Worker Previews existed, the page shows a **Set up Worker Previews** banner. Select **Set up**, then **Switch to Worker Previews**. Previews have no bindings, vars or secrets (the OAuth signing key is for production only), so the Preview settings need nothing. The switch can't be undone.

Don't use `npx wrangler versions upload` as the preview command. Each preview branch is its own **Preview** with its own name, so it fails with "The name in your wrangler.json file (deck) must match the name of your Worker".

`wrangler preview` is an **open beta** command; every run prints a beta warning. It needs the `previews` block in `app/wrangler.jsonc`. The block is empty because previews have nothing of their own to configure. Assets and compatibility settings stay at the top level.

**Each preview branch saves its own copy of the build settings the first time it builds.** Changing the base preview settings later doesn't change branches that already exist. If a branch keeps failing with an old command or token after you've fixed the base settings, open that branch's own **Settings** > **Builds** and fix it there.

Each preview build creates or updates a Preview named after the branch. Its Preview URL is `<branch>-deck.<subdomain>.workers.dev` (for example `feat-oauth-login-deck.simpson-brian-m.workers.dev`), and the PR gets a comment with it when the GitHub integration can comment. Previews use `workers.dev` because `preview_urls` is `true`. The `deck.rhinoautomator.com` route has no `previews_enabled`, so it serves production only. Preview URLs are public, and `workers.dev` adds `X-Robots-Tag: noindex`. Previews need the account's `workers.dev` subdomain to exist (**Workers & Pages** > **Account details** / **Subdomain**). Free plan: 100 Previews per Worker and 100 deployments per Preview. Cloudflare deletes the oldest when you hit a limit.

Docs: [Build branches](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/), [Preview command](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#preview-command), [Previews](https://developers.cloudflare.com/workers/previews/), [Previews configuration](https://developers.cloudflare.com/workers/previews/configuration/#wrangler-configuration-file), [Preview custom domains and workers.dev](https://developers.cloudflare.com/workers/previews/custom-domains/).

Free plan build limits: 3,000 build minutes a month, 1 concurrent build, 20-minute timeout.

### 4. Custom domain

Nothing to click if step 1 was done: `routes` in `app/wrangler.jsonc` has `custom_domain: true`, so the first `wrangler deploy` attaches `deck.rhinoautomator.com` and creates its DNS record and certificate. Confirm it under Worker **deck** > **Settings** > **Domains & Routes**. If it's missing (for example, the build log shows a custom-domain error because a DNS record was still there), fix DNS and **Retry build**, or add it there with **+ Add** > **Custom domain** > `deck.rhinoautomator.com`.

`workers_dev` is `false`, so the production Worker isn't reachable on `deck.<subdomain>.workers.dev`; only the custom domain and version preview URLs serve it.

### 5. Check the first build log

- No automatic install step runs before the build command (`SKIP_DEPENDENCY_INSTALL` took effect).
- `workers-build.sh` prints `node v22.x; pnpm 9.2.0`, and `pnpm install` reports `Done`.
- `branch: trunk; commit: <7 chars>` is printed by `build-prod.sh`.
- The deploy step lists `deck.rhinoautomator.com (custom domain)` as a trigger.

## Post-deploy verification

```sh
# 200, text/html
curl -I https://deck.rhinoautomator.com/

# 200, text/html, same ETag as / (SPA fallback, not 404)
curl -I https://deck.rhinoautomator.com/some/deep/path

# 200, text/javascript, Cache-Control: public, max-age=0, must-revalidate
curl -I https://deck.rhinoautomator.com/sw.js

# 200, application/manifest+json, same Cache-Control
curl -I https://deck.rhinoautomator.com/manifest.webmanifest

# After #8 lands: 200, Content-Type: application/json (NOT text/html), and the
# body's client_id is https://deck.rhinoautomator.com/oauth-client-metadata.json
curl -i https://deck.rhinoautomator.com/oauth-client-metadata.json
```

A `text/html` response for `oauth-client-metadata.json` means the file isn't in `desktop/dist` and the SPA fallback answered instead.

Then open the site, check **Settings** > **About** shows the source link points at `github.com/bmsimp/deck`, and do the sign-in test yourself. Never hand a Bluesky password to an agent.

## Caching

Workers static assets send `Cache-Control: public, max-age=0, must-revalidate` plus an ETag on every file by default, so `index.html`, `sw.js` and `manifest.webmanifest` always revalidate and users pick up new builds. That's why there's no `_headers` file. Hashed files under `/assets/` could be marked `immutable` later for speed with a `desktop/public/_headers` rule; it isn't needed for correctness.

## Manual deploy (fallback)

From a Linux checkout (pnpm `patches/` fail to apply on Windows), with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` set in your own shell:

```sh
pnpm install --frozen-lockfile
cd app && ./scripts/publish-prod.sh
```

## The second domain, atmosdeck.app (#180)

The app is moving to `atmosdeck.app`. One deployment serves both domains, with an OAuth client for each: `docs/adr/0004-one-deployment-two-domains.md`. The first release with it creates the DNS record and certificate, as it did for the first domain.

Brian, **before** that release merges into `trunk`:

1. **Build token.** The token Workers Builds deploys with must reach the `atmosdeck.app` zone. Under **My Profile** > **API Tokens**, open the `deck` build token and check that its Workers Routes permission covers that zone or all zones. If it doesn't, the deploy fails and the old version stays live.
2. **Rate limit.** Copy the rule for `/oauth/client-assertion` from the `rhinoautomator.com` zone to `atmosdeck.app` (**Security** > **Security rules**). Rules are per zone.
3. **KLIPY.** Check whether the key is limited to a domain, and add `atmosdeck.app` if so.

Afterwards:

1. `curl -i https://atmosdeck.app/oauth/client-metadata.json` returns 200 `application/json`, with a `client_id` equal to that address.
2. `https://atmosdeck.app/oauth/jwks.json` has the same `kid` as `https://deck.rhinoautomator.com/oauth/jwks.json`.
3. By hand: sign in, wait out a refresh (an hour) and sign out on `atmosdeck.app`, and check that accounts on the old domain are still signed in.

## Notes for #8 (OAuth)

- The production OAuth client lives at `https://deck.rhinoautomator.com/oauth-client-metadata.json`, so its `client_id` and redirect URI are on the production domain.
- The `dev` branch's preview has its own client, "Atmosdeck (dev)", at `https://dev-deck.simpson-brian-m.workers.dev/oauth-client-metadata.json`. `app/lib/oauth-client-metadata.ts` picks it when `WORKERS_CI_BRANCH` is exactly `dev`. Renaming the branch, the Worker or the `workers.dev` subdomain changes that address, so update it there too.
- Every other branch's preview is built with the production client, which doesn't list its address, so OAuth sign-in won't work there. Test sign-in on the `dev` preview, on production or locally.
- Whatever #8 adds to the build output must land in `app/desktop/dist` for Workers Builds to serve it.

## Known facts (verified 2026-12-09, still true)

- **The app is static, apart from two OAuth paths.** Since #43 a small Worker script answers `/oauth/jwks.json` and `/oauth/client-assertion` (see [OAuth signing key](#oauth-signing-key)); everything else is static files. Vite + SolidJS single-page app with real URL paths (`packages/solid-page-router` uses `history.pushState`), so unknown paths must fall back to `index.html`.
- **Build-time config** lives in `app/desktop/.env` (Vite's root is `desktop/`). `VITE_MODE=desktop` is required, or the UI takes its mobile branches.
- **It does not build on Windows.** `pnpm install` fails in `applyPatchToDir` while applying `patches/`. Build on Linux (Docker `node:22-bookworm`, CI or Workers Builds).
- **`wrangler` ^4.173.1 is a devDependency** of `app/` (lockfile: 4.173.1; was 4.46.0 before #47). Worker Previews need 4.135.0 or later.

## OAuth signing key

Since #43 the live site is a confidential OAuth client, so accounts stay signed in for up to 2 years instead of 2 weeks. Why, and what it costs: `docs/adr/0003-confidential-oauth-client.md`.

**How it works.** `app/worker/index.ts` is the Worker's script. `assets.run_worker_first` in `app/wrangler.jsonc` sends it only two paths; every other request is served from the static files as before, including the single-page fallback.

- `GET /oauth/jwks.json`: the public half of the key, which the client metadata names as its `jwks_uri`.
- `POST /oauth/client-assertion`: signs a client assertion for a request with a valid DPoP proof and one of the live domains as its `Origin`, for that domain's client. The origin check stops other web pages, not other programs (see the ADR). It stores and logs nothing.

The key is one Worker secret, **`OAUTH_PRIVATE_KEY`**: an ES256 (P-256) private key as a JWK. `secrets.required` in `app/wrangler.jsonc` makes a deploy without it fail, which leaves the old version live. Previews don't need it: `secrets` isn't inherited by the `previews` block, and previews aren't confidential clients.

Agents never create, see or handle the real key. Only Brian does, with the steps below.

### Add the key (Brian, once, before the release that includes #43 merges into `trunk`)

From the repo root, signed in to Wrangler (`npx wrangler login`) on the Cloudflare account that owns the Worker:

```sh
node app/scripts/generate-oauth-key.mjs | npx wrangler secret put OAUTH_PRIVATE_KEY --name deck
```

The script writes the key straight into Wrangler. It never touches the disk, and it refuses to print the key to a terminal. It prints the key's `kid`, which is safe to share. Check afterwards under Worker **deck** > **Settings** > **Variables and Secrets**: `OAUTH_PRIVATE_KEY` should be listed as a secret.

`wrangler secret put` deploys a new version of the Worker straight away, with the secret and the current code. That's harmless before the release: the current code has no script, so the secret goes unused.

**Not verified:** whether Cloudflare accepts a secret on a Worker that has no script yet. If it refuses, release once without the `secrets` line in `app/wrangler.jsonc`, run the command above right after that deploy, then put the line back in the next release. In between, signing in and refreshing fail (the Worker answers 500), but sessions aren't lost. They work again as soon as the secret is there.

### After the release

1. Wait 10 minutes. Authorization servers cache client metadata and the key set for that long.
2. Without signing in, check that the key set is served: `curl -i https://deck.rhinoautomator.com/oauth/jwks.json` returns 200 `application/json` with one key that has `kid`, `alg` `ES256` and `use` `sig`, and no `d`.
3. Check that `bsky.social` accepts the live client: in the app, start adding an account and stop at Bluesky's sign-in page. Reaching it means the pushed authorization request, which carries an assertion, was accepted. Don't sign in for this check.
4. By hand: an account that was already signed in still works after **Update**, and still works an hour later (after its first refresh). A new sign-in works. Signing an account out works.

### Replace the key

Only if it may have leaked. Replacing it **signs every account out once**: Bluesky bound each session to the old key. Run the same command as above. It overwrites the secret and deploys at once. Within 10 minutes (the servers' cache) every account has to sign in again.

### Never

- Don't delete the secret or remove the script while the site is a confidential client: nobody could sign in or refresh until it's back.
- Don't make the production client public again (`confidential` in `app/worker/oauth-client.ts`). Every account that has refreshed since would be signed out. See the ADR.

## Repo conventions

- Read `CLAUDE.md` and `docs/agents/`. Issues go on **`bmsimp/deck`**, never on `mary-ext/skeetdeck` (the `mary-ext` remote). Never push to `mary-ext`.
- Use Conventional Commits (`type(scope): subject`) with the Co-Authored-By trailer.
- Default branch is `dev`; `trunk` is what is live. See `docs/agents/release.md`.

## Known risks (not part of this task)

The fork is frozen at upstream's last release. Bluesky API changes and the hard-coded `*.bsky.app` media hosts are maintenance risks for later, not blockers for deploying.
