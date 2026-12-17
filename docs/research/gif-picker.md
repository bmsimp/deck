# GIF picker: provider, key ownership and playback

> Display (scope A) is tracked in [#68](https://github.com/bmsimp/deck/issues/68), the picker (scope B) in [#21](https://github.com/bmsimp/deck/issues/21).

Research for [bmsimp/deck#21](https://github.com/bmsimp/deck/issues/21), 2026-12-17. Repo references are at `40f8fbda`.

Labels: **Source** = the linked page or code says it. **Observed** = I tested it on 2026-12-17, about 14:27 to 14:31 UTC. **Inferred** = my conclusion.

## Short answer

1. **Provider: KLIPY.** The official app uses it, and the official app plays KLIPY embeds inline automatically. It is free, and ads are optional. GIPHY charges a negotiated fee above 100 calls an hour, and the official app treats a GIPHY link as external media.
2. **Key: the maintainer registers a KLIPY key and ships it in the client. No Worker proxy.** KLIPY requires requests to come from the end user's client and forbids proxies without prior written approval. GIPHY also forbids proxying. Moving the key into the Worker would hide it but break either provider's standard rules.
3. **Don't build on Bluesky's proxy (`gifs.bsky.app`).** It works from any origin today with no key, but I found no documentation or permission for third-party use.
4. **Fix display first, as its own change.** KLIPY posts show as plain link cards in deck today. The fix needs no key, account or provider decision.

Ask KLIPY two things before shipping the picker (developers@klipy.com): whether uploading the preview image as the post's `thumb` blob is allowed, and whether a key visible in a public web client is fine. See [Q2](#2-klipy-api) and [Q5](#5-key-ownership-and-the-worker-proxy).

## 1. How the official Bluesky app does GIFs

Links are pinned to social-app `9ff9fe7e` (2026-12-17).

### Search and featured

- **Source:** The app calls `https://gifs.bsky.app/klipy/v2/search` and `/klipy/v2/featured` ([constants.ts L217-222](https://github.com/bluesky-social/social-app/blob/9ff9fe7e2f56ad35fa60b8813c40be08bc02d3c4/src/lib/constants.ts#L217-L222)).
- **Source:** It sends `client_key=bluesky-web`, `limit=30`, `contentfilter=low` (commented as PG-13), a `locale`, `q` and the page cursor `pos`. It sends no API key ([queries.ts L42-92](https://github.com/bluesky-social/social-app/blob/9ff9fe7e2f56ad35fa60b8813c40be08bc02d3c4/src/features/gifPicker/queries.ts#L42-L92)).
- **Source:** The response uses Tenor's schema ([types.ts](https://github.com/bluesky-social/social-app/blob/9ff9fe7e2f56ad35fa60b8813c40be08bc02d3c4/src/features/gifPicker/types.ts#L1-L33)).
- **Source:** The switch from Tenor was [PR #10240](https://github.com/bluesky-social/social-app/pull/10240), merged 2026-04-17 and released in [1.121.0](https://github.com/bluesky-social/social-app/releases/tag/1.121.0) on 2026-04-22. This confirms the issue's secondary source.

| Request, with `Origin: https://example.com`                  | Observed                              |
| ------------------------------------------------------------ | ------------------------------------- |
| GET `/klipy/v2/featured` and `/search`, made-up `client_key` | 200, `Access-Control-Allow-Origin: *` |
| GET `/klipy/v2/featured`, no `client_key` or Origin          | 200                                   |
| OPTIONS with `content-type` requested                        | 204, `content-type` allowed           |
| GET `/tenor/v2/featured`                                     | 403, "Tenor API is discontinued"      |

No rate-limit headers appeared in six consecutive requests. **Inferred:** the proxy is technically usable by third parties, but deck would be spending Bluesky's KLIPY access and could lose it without notice. I found no source for the proxy in public bluesky-social repos. PR #10240's description refers to a separate `tango` repo.

### What goes in the post

**Source:** The record is an ordinary `app.bsky.embed.external` ([resolve.ts L239-276](https://github.com/bluesky-social/social-app/blob/9ff9fe7e2f56ad35fa60b8813c40be08bc02d3c4/src/lib/api/resolve.ts#L239-L276), [api/index.ts L436-455](https://github.com/bluesky-social/social-app/blob/9ff9fe7e2f56ad35fa60b8813c40be08bc02d3c4/src/lib/api/index.ts#L436-L455)):

```
uri:         https://static.klipy.com/ii/<hash>/<xx>/<yy>/<gifSlug>.gif?hh=<height>&ww=<width>&mp4=<mp4Slug>&webm=<webmSlug>
title:       content_description, or title if that is empty
description: "Alt: <text>" if the user wrote alt text, otherwise "ALT: <title>"
thumb:       uploaded blob of media_formats.preview
```

- `hh` and `ww` come from the `gif` format. `mp4` and `webm` are file names without extensions. KLIPY names each format differently, so a player can't work them out from the GIF URL.
- The prefix is case-sensitive and meaningful: `Alt: ` marks user-written text, `ALT: ` marks the default ([gif-alt-text.ts](https://github.com/bluesky-social/social-app/blob/9ff9fe7e2f56ad35fa60b8813c40be08bc02d3c4/src/lib/gif-alt-text.ts#L1-L36)).
- **Observed:** all 98 recent KLIPY posts I sampled had exactly `hh, ww, mp4, webm`. 16 used `Alt: ` and 82 used `ALT: `. Thumbnails I checked were JPEG.

### Display

**Source:** [embed-player.ts L675-867](https://github.com/bluesky-social/social-app/blob/9ff9fe7e2f56ad35fa60b8813c40be08bc02d3c4/src/lib/strings/embed-player.ts#L675-L867).

- **KLIPY:** matches host `static.klipy.com`, a path starting `/ii/`, and positive `hh` and `ww`. It rewrites the host to `k.gifs.bsky.app`, replaces the file name with the WebM or MP4 slug, and drops the query. With neither slug, web falls back to a link card.
- **Tenor:** matches `media.tenor.com` with an ID containing `AAAAC`. It rewrites to `t.gifs.bsky.app`, using `AAAP3` for WebM and `AAAP1` for MP4.
- **Order:** WebM first, except on Safari, where MP4 goes first because looping WebM stops at the second loop.
- **Consent:** Tenor and KLIPY skip the external-media prompt because Bluesky proxies them. GIPHY is not on that list ([L92-100](https://github.com/bluesky-social/social-app/blob/9ff9fe7e2f56ad35fa60b8813c40be08bc02d3c4/src/lib/strings/embed-player.ts#L92-L100)).
- **Known gap:** KLIPY GIFs restored from an official-app draft lose both slugs and show as cards on web ([issue #10749](https://github.com/bluesky-social/social-app/issues/10749), open; [fix PR #12659](https://github.com/bluesky-social/social-app/pull/12659), open). Deck will meet these posts too.

## 2. KLIPY API

| Topic          | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Endpoints      | **Source:** Tenor-compatible `https://api.klipy.com/v2/search`, `/v2/featured`, `/v2/registershare` and others ([migration guide](https://docs.klipy.com/migrate-from-tenor)). Native form: `/api/v1/{app_key}/gifs/...` ([trending](https://docs.klipy.com/gifs-api/gifs-trending-api)).                                                                                                                                                                                                       |
| Key location   | **Source:** `key` query parameter on v2 ([search](https://docs.klipy.com/migrate-from-tenor/search)), a path segment on the native API. Either way it is visible in the URL.                                                                                                                                                                                                                                                                                                                    |
| Limits         | **Source:** 100 requests an hour in testing, "unlimited" in production ([quickstart](https://docs.klipy.com/getting-started)). KLIPY still reserves the right to limit or block ([API Terms s.2](https://klipy.com/support/api-terms)).                                                                                                                                                                                                                                                         |
| Approval       | **Source:** "a simple form" in the Partner Panel ([developers page](https://klipy.com/developers)). No criteria or turnaround time are published.                                                                                                                                                                                                                                                                                                                                               |
| Cost and ads   | **Source:** the Ads API is "completely optional" and toggled per key ([developers page](https://klipy.com/developers)). No fee is mentioned for the content API.                                                                                                                                                                                                                                                                                                                                |
| Attribution    | **Source:** the "Search KLIPY" placeholder is required; "Powered by KLIPY" is marked optional ([attribution](https://docs.klipy.com/attribution)). The API Terms separately require visible brand attribution and any creator or source details KLIPY supplies ([s.4-5](https://klipy.com/support/api-terms)). **Inferred:** show both the placeholder and the mark.                                                                                                                            |
| Proxying       | **Source:** requests and media loads "must originate from the user's mobile app, desktop app, or web browser", with no proxies without prior written approval ([integration requirements](https://docs.klipy.com/integration-requirements)).                                                                                                                                                                                                                                                    |
| Media URLs     | **Source:** load media directly from the returned URLs; don't rewrite, re-host or store them (same page).                                                                                                                                                                                                                                                                                                                                                                                       |
| Caching        | **Source:** no caching or storing of KLIPY content, except search thumbnails in the user's copy of the app ([API Terms s.1](https://klipy.com/support/api-terms)).                                                                                                                                                                                                                                                                                                                              |
| Results        | **Source:** don't reorder, filter or mix results with another provider's ([integration requirements](https://docs.klipy.com/integration-requirements)).                                                                                                                                                                                                                                                                                                                                         |
| Content filter | **Source:** `contentfilter` takes `off`, `low`, `medium` or `high` and defaults to `off` ([search](https://docs.klipy.com/migrate-from-tenor/search), [values](https://docs.klipy.com/gifs-api/gifs-trending-api)). Levels: `high` = G; `medium` = G and PG; `low` = G, PG and PG-13; `off` = also R, without nudity ([filtering](https://docs.klipy.com/content-filtering), table image). Keyword blocks are set in the Partner Panel ([filtering](https://docs.klipy.com/content-filtering)). |
| CORS           | **Observed:** `api.klipy.com` allows any origin, including preflight. `static.klipy.com` allows any origin and supports range requests.                                                                                                                                                                                                                                                                                                                                                         |

**Inferred, needs KLIPY's answer:** the thumbnail blob is a stored copy of KLIPY content on the user's PDS. The official app does this, but Bluesky may have its own agreement. If KLIPY says no, leave out `thumb`. The lexicon makes it [optional](https://github.com/bluesky-social/bsky/blob/5d6aff8d2bfae91b0744b5aab22fa9d9bd84401f/lexicons/app/bsky/embed/external.json).

## 3. GIPHY API

Unless noted, **Source** is the [GIPHY API docs](https://developers.giphy.com/docs/api/).

- **Endpoints and key:** `api.giphy.com/v1/gifs/search` and `/trending`, with `api_key` in the query. There is also a [Tenor-compatible v2 API](https://developers.giphy.com/docs/api/tenor-migration/).
- **Limits and cost:** keys start as beta keys at 100 calls an hour. For more, you apply, and if you qualify GIPHY emails "to discuss pricing". No price is published.
- **Client side only:** "Do not proxy requests to GIPHY, either API calls or media URL loads."
- **Other bans:** caching responses or media, changing media URLs, reordering or filtering results, and mixing providers in one grid.
- **Attribution:** conspicuous "Powered By GIPHY" marks are required.
- **Filter:** `rating` takes `g`, `pg`, `pg-13` or `r`. Without it, all ratings are returned.
- **CORS, observed:** `api.giphy.com` returns `Access-Control-Allow-Origin: *`, even on a 401 with no key.

**Inferred:** a production key isn't realistic for a free hobby app, because the price is unknown and approval is discretionary. A beta key's 100 calls an hour would be shared by every deck user.

## 4. Tenor

- **Source:** Google retired the API on 2026-06-30 and stopped accepting new clients on 2026-01-13 ([Google support](https://support.google.com/tenor/answer/10455265)). That page covers the API and doesn't promise that media URLs will keep working.
- **Observed:** old media still serves. I took up to 40 distinct GIFs from each of three sets of real posts and sent HEAD requests:

| Posts created    | `t.gifs.bsky.app` WebM | `t.gifs.bsky.app` MP4 | `media.tenor.com` GIF |
| ---------------- | ---------------------- | --------------------- | --------------------- |
| 2024-12-30 to 31 | 39 of 40               | 39 of 40              | 39 of 40              |
| 2025-05-31       | 40 of 40               | 40 of 40              | 40 of 40              |
| 2026-12-11 to 17 | 40 of 40               | 40 of 40              | 40 of 40              |

- The one failure was a 404 on every host. **Inferred:** that GIF was probably removed at Tenor.
- Keep the Tenor path. Some accounts still post new Tenor embeds.

## 5. Key ownership and the Worker proxy

**A public key in the client is the standard setup.** **Inferred** from both providers' rules: a static web app that must call the API from the browser can't hide its key. I found no key-secrecy clause in KLIPY's [API Terms](https://klipy.com/support/api-terms), and no documented way to restrict a key by referrer. I could not read GIPHY's terms.

**Risk (inferred):** someone could copy the key. With an unlimited production key the main harm is KLIPY revoking it. With a test key, one person could use up the hourly quota for everyone. `bmsimp/deck` is a public repo, so a key committed to `app/desktop/.env` would also be inherited by forks. A `VITE_*` build variable avoids that, but the key is still in the bundle, and `docs/handoff/cloudflare-worker.md` currently says not to set `VITE_*` build variables.

### If KLIPY approved a proxy anyway

- **Config:** add `main`, an `assets.binding`, and `run_worker_first: ["/api/*"]` to `app/wrangler.jsonc`. Other paths stay asset-first ([docs](https://developers.cloudflare.com/workers/static-assets/binding/#run_worker_first)).
- **Secret:** `wrangler secret put` creates and deploys a new version immediately ([docs](https://developers.cloudflare.com/workers/configuration/secrets/)). Previews don't inherit production settings and need their own secret ([docs](https://developers.cloudflare.com/workers/previews/configuration/)).
- **Free limits:** 100,000 Worker requests a day, 10 ms CPU and 50 subrequests per request ([docs](https://developers.cloudflare.com/workers/platform/limits/)). Asset requests stay free. Over the limit, matched paths return 429 ([docs](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)).
- **Caching:** the Cache API works on custom domains, per data centre ([docs](https://developers.cloudflare.com/workers/runtime-apis/cache/)). Avoid Workers Cache, which makes static asset requests billable ([docs](https://developers.cloudflare.com/workers/cache/)). Either would also need KLIPY's approval.
- **Abuse control:** the rate-limit binding is approximate and counted per location ([docs](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)). **Inferred:** an Origin check stops other websites but not scripts, so the proxy would itself be an open, keyless GIF API unless it authenticated users.

## 6. What this repo needs

### Display today

- `detectSnippet` only treats `media.tenor.com` as a GIF (`app/com/lib/snippet.tsx:68-84`). `static.klipy.com` falls through to a link (`:136-142`). **Observed:** running that function on a real KLIPY post URL returned `LINK`.
- **So every KLIPY embed fails to play.** It renders as a card with a thumbnail, domain and title (`app/com/components/embeds/EmbedLink.tsx:146-173`), linking to the raw GIF.
- Only the `ALT: ` prefix is stripped (`snippet.tsx:81`), so user-written alt text is read out with a leading "Alt: ". This affects Tenor GIFs too.
- The player has one WebM source and no poster, `muted` or error fallback (`EmbedLink.tsx:45-68`). Per the official app's source, looping WebM stops early on Safari.

**Which media host to use:** both `static.klipy.com` and `k.gifs.bsky.app` returned all 40 sampled GIFs in both formats.

- **Observed:** for a file that doesn't exist, `static.klipy.com` returns 200 with a "Content no longer available" video, not a 404. A removed GIF therefore plays that instead of raising an error.
- `static.klipy.com` fits KLIPY's "load directly" rule and avoids relying on Bluesky's CDN. KLIPY then sees viewers' IP addresses.
- `k.gifs.bsky.app` matches the official app and deck's existing Tenor handling, and hides viewers from KLIPY. KLIPY's rules forbid rewriting without written approval.

**Decided by the maintainer, 2026-12-17: `static.klipy.com`.** It was the suggested option because the maintainer will be accepting KLIPY's rules for the picker. Use `preload="none"` with the post thumbnail as the poster, so KLIPY is only contacted on play.

### Post composer

- The button belongs beside the image and emoji buttons (`app/desktop/components/composer/ComposerPane.tsx:1150-1187`). `EmojiFlyout.tsx` is a ready pattern for a lazy-loaded flyout, and `app/com/icons/outline-gif-box.tsx` already exists.
- **The picker can't just set `draft.external`.** That field is a URL string (`composer/utils/state.ts:40`), and both preview and submit resolve it through `cardyb.bsky.app` (`ComposerPane.tsx:268-295`, `:1294-1300`; `app/api/queries/get-link-meta.ts:8-44`). **Observed:** cardyb returned "Unable to generate link preview" for a KLIPY GIF URL, which deck turns into an error.
- It needs a separate GIF field holding the URI, title, alt text and preview URL. The existing external-embed write (`ComposerPane.tsx:387-404`) can then be reused, and quote posts already work through `recordWithMedia` (`:417-425`).
- Other places that need the new field: the submit check (`:202`), image exclusivity (`:827-828`), suggested link cards (`:1090`), saved drafts (`composer/utils/draft-db.ts:13-21`, plus the save and apply dialogs) and `isStateFilled` (`state.ts:111-123`), which already ignores `external`.

### DMs

- **A DM can't carry a GIF embed.** `messageInput.embed` allows only `app.bsky.embed.record` and `chat.bsky.embed.joinLink` ([lexicon L48-51](https://github.com/bluesky-social/bsky/blob/5d6aff8d2bfae91b0744b5aab22fa9d9bd84401f/lexicons/chat/bsky/convo/defs.json#L48-L51)). The installed `@atcute/bluesky` 5.0.2 types match.
- The lexicon move is confirmed: atproto's README names `bluesky-social/bsky` as the [canonical source](https://github.com/bluesky-social/atproto/blob/42901710541bc293f03d5c28a4d4afe0375f50de/lexicons/README.md).
- In the official source I found the GIF picker used only by the post composer.
- Deck's DM code sends only text and facets (`app/desktop/lib/messages/channel.ts:293-301`) and renders only text (`messages/components/MessageItem.tsx:47-49`). A GIF could only be sent as a plain link. **Suggest leaving the button at `Composition.tsx:70-72` commented out.**

### CSP and service worker

- No CSP is set in the repo: no meta tag in `app/desktop/index.html` and no `_headers` file. Nothing blocks the new hosts.
- The service worker only precaches built files and has no runtime caching (`app/vite.config.ts:18-24`), so it won't store GIFs or API responses.

## Not verified

- **GIPHY's API Terms.** `support.giphy.com` returned 403 to automated requests, so only the developer docs are covered. One fee article loaded with a full browser user agent and matched the docs; I cite the docs instead.
- **Permission to use `gifs.bsky.app`, `t.gifs` or `k.gifs`.** No policy found either way. Rate limits are unknown.
- **KLIPY's approval criteria**, and whether a keyed v2 response matches the Bluesky proxy's shape exactly. I had no key.
- **Real playback.** I checked status codes and content types, not playback in browsers, Safari included.
- **Response headers on the live site.** The CSP finding is from the repo only.

## Suggested scope

**A. Display fix (small, no key, can ship now)**

1. Recognise `static.klipy.com/ii/...` with valid `hh` and `ww` and at least one slug. Otherwise keep the link card.
2. Return WebM and MP4 sources for KLIPY and Tenor, with MP4 first on Safari.
3. Strip both `ALT: ` and `Alt: `.
4. Add `muted`, `playsinline`, a thumbnail poster, and a link-card fallback on error.
5. Unit-test `detectSnippet` for KLIPY with both, one and no slugs, Tenor, and both alt prefixes.

**B. Picker for posts (medium, needs a KLIPY key)**

1. Maintainer: register, ask the two questions above, request production access, keep ads off.
2. Add a KLIPY client for `featured` and `search` with paging, debounce and an explicit `contentfilter`, read from a user setting. **Decided by the maintainer, 2026-12-17:** the filter is configurable and defaults to PG-13 (`low`). Add it as an optional preference, like `hideVerificationBadges` (`app/desktop/globals/settings.ts:34-35`), so it needs no migration, and include it in settings backup (`app/desktop/lib/settings/backup.ts`). Call `registershare` when a GIF is picked, as KLIPY recommends.
3. Add the flyout with the "Search KLIPY" placeholder and KLIPY mark. Keep results in the order returned.
4. Add the composer GIF field, alt-text editing, preview, drafts and submit, writing the exact format in Q1 so other clients can play it.

**C. Not planned:** GIFs in DMs (the lexicon doesn't allow them), a Worker proxy (provider rules), and GIPHY search.
