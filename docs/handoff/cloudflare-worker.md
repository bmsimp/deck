# Handoff: deploy the deck fork as a Cloudflare Worker

Tracking issue: bmsimp/deck#44.

## Goal

Host this fork of Skeetdeck (`bmsimp/deck`) as a **Cloudflare Worker with static assets**, not a Cloudflare Pages project, at **`https://deck.rhinoautomator.com`**. Free plan only. Cloudflare's GitHub integration (**Workers Builds**) builds and deploys on push. GitHub holds no Cloudflare secrets.

Done means: the Worker serves the built app, reloading a deep link like `/some/path` returns the app instead of a 404, and Brian can sign in and use a deck.

## Status (2026-12-15)

Landed in the PR for #44 (branch `chore/cloudflare-worker`):

- `app/wrangler.jsonc`: assets-only Worker named **`deck`** (no `main`), `assets.directory` `./desktop/dist`, `not_found_handling` `single-page-application`, `compatibility_date` `2026-12-15`, custom domain route `deck.rhinoautomator.com`, `workers_dev: false`, `preview_urls: true`.
- `app/scripts/workers-build.sh`: the Workers Builds build command. It enables Corepack, runs `pnpm install --frozen-lockfile` at the repo root (the workspace root, where `pnpm-lock.yaml` and `packageManager` live), then runs `build-prod.sh`. It doesn't rely on Cloudflare's automatic install (see step 2).
- `app/scripts/build-prod.sh`: the production build. It fills `VITE_GIT_COMMIT` and `VITE_GIT_BRANCH` from `WORKERS_CI_COMMIT_SHA` and `WORKERS_CI_BRANCH` (injected by Workers Builds), falling back to git locally.
- `app/scripts/publish-prod.sh`: manual deploy (`build-prod.sh`, then `wrangler deploy`). Workers Builds is the normal path; this is a fallback.
- Deleted `app/desktop/public/_routes.json` (Pages-only) and `.forgejo/workflows/publish.yml` (Pages deploy for the dead Codeberg repo). GitHub Actions `ci` stays as the typecheck and build check.
- `VITE_GIT_SOURCE` in `app/desktop/.env` now points at `https://github.com/bmsimp/deck`. Branding stays "Skeetdeck" 26.4.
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
| Root directory                 | `app`                                                                    |
| Build command                  | `bash scripts/workers-build.sh`                                          |
| Deploy command                 | `npx wrangler deploy`                                                    |
| API token                      | leave the default (Cloudflare creates one)                               |

Build variables (**Build variables and secrets**):

| Name                      | Value  | Why                                                                            |
| ------------------------- | ------ | ------------------------------------------------------------------------------ |
| `NODE_VERSION`            | `22`   | Matches GitHub CI. The image default is Node 24.                               |
| `SKIP_DEPENDENCY_INSTALL` | `true` | Turns off Cloudflare's automatic install; `workers-build.sh` installs instead. |

Don't set `PNPM_VERSION`. Corepack reads `packageManager` (`pnpm@9.2.0`) from the repo-root `package.json`, which wins over `PNPM_VERSION`. Don't set `VITE_*` variables either; `app/desktop/.env` and `build-prod.sh` cover them.

Why `SKIP_DEPENDENCY_INSTALL`: the [build image docs](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/) say Workers Builds reads `packageManager` from the root directory's `package.json` and also from the repo top level when the root directory is a subfolder. They also say "the lockfile in your repository still determines which package manager installs your dependencies". They don't say which directory the automatic install runs in, or whether lockfile detection looks above the root directory. Our `pnpm-lock.yaml` and `pnpm-workspace.yaml` are only at the repo root, and `app/` has neither. The same page documents `SKIP_DEPENDENCY_INSTALL` (`1` or `true`) "to disable automatic dependency installation and run a custom install command instead". So the build command does its own install at the repo root. That covers the `packages/*` workspace builds and `patches/`.

Click **Save and Deploy** (or **Deploy**).

### 3. Non-production branches (preview URLs)

Worker **deck** > **Settings** > **Build** > **Branch control**:

- Production branch: `trunk`.
- Tick **Enable non-production branch builds** (the docs also call it **Enable Preview Builds**).
- Preview command (also labelled non-production branch deploy command): **`npx wrangler versions upload`**. Change this from the default `npx wrangler preview`: the pinned wrangler 4.46.0 has no `preview` command, so the default would fail every branch build.

Each branch build then uploads a version without promoting it and posts a version preview URL on `*.workers.dev` (the PR gets a comment when the GitHub integration can comment). The docs list no plan restriction, but they don't state free-plan support outright either; if branch builds fail with a plan error, untick the box. Previews need the account's `workers.dev` subdomain to exist (**Workers & Pages** > **Account details** / **Subdomain**).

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

## Notes for #8 (OAuth)

- The OAuth client lives at `https://deck.rhinoautomator.com/oauth-client-metadata.json`, so `client_id` and redirect URIs are on the production domain. Version preview URLs (`*.workers.dev`) aren't listed there, so OAuth sign-in won't work on preview builds; test sign-in on production or locally.
- Whatever #8 adds to the build output must land in `app/desktop/dist` for Workers Builds to serve it.

## Known facts (verified 2026-12-09, still true)

- **The app is static only.** Vite + SolidJS single-page app with real URL paths (`packages/solid-page-router` uses `history.pushState`), so unknown paths must fall back to `index.html`.
- **Build-time config** lives in `app/desktop/.env` (Vite's root is `desktop/`). `VITE_MODE=desktop` is required, or the UI takes its mobile branches.
- **It does not build on Windows.** `pnpm install` fails in `applyPatchToDir` while applying `patches/`. Build on Linux (Docker `node:22-bookworm`, CI or Workers Builds).
- **`wrangler` ^4.46 is a devDependency** of `app/` (lockfile: 4.46.0).

## Repo conventions

- Read `CLAUDE.md` and `docs/agents/`. Issues go on **`bmsimp/deck`**, never on `mary-ext/skeetdeck` (the `upstream` remote). Never push to `upstream`.
- Use Conventional Commits (`type(scope): subject`) with the Co-Authored-By trailer.
- Default branch is `trunk`.

## Known risks (not part of this task)

The fork is frozen at upstream's last release. Bluesky API changes and the hard-coded `*.bsky.app` media hosts are maintenance risks for later, not blockers for deploying.
