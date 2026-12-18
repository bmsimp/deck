# Bluesky's design language, read from source

Research for [bmsimp/deck#127](https://github.com/bmsimp/deck/issues/127) (child of map [#126](https://github.com/bmsimp/deck/issues/126)), 2026-12-17.

Sources:

- **social-app** = [`bluesky-social/social-app`](https://github.com/bluesky-social/social-app) at `740917fd` (main, committed 2026-12-17). Links below are pinned to that commit. Code is MIT; some assets are not (see [section 7](#7-icons-and-licence)).
- **alf** = [`@bsky.app/alf@0.2.2`](https://www.npmjs.com/package/@bsky.app/alf/v/0.2.2), the version social-app depends on (`package.json` `"@bsky.app/alf": "^0.2.2"`). Its declared repo, `bluesky-social/toolbox`, is not public, so I read the TypeScript sources shipped in the npm tarball (`src/`). MIT. Browse them at `https://unpkg.com/@bsky.app/alf@0.2.2/src/<file>`. Line numbers are for those files.

All numbers are React Native units, which render as CSS px on web. "Hairline" is `StyleSheet.hairlineWidth`, 1px on web.

## Short answer

| Thing | Value |
| --- | --- |
| Font | Inter (variable), falling back to the system stack. Letter spacing 0. Contextual alternates off. |
| Body text | 15px, line height 1.3 (20px). Post body, author name, handle and timestamp are all 15px. |
| Meta and counts | Counts 13.1px. Link-card domain 11.3px. No tabular figures on counts. |
| Weights | 400, 500, 600, 700. Display name is 600. |
| Spacing scale | 2, 4, 8, 12, 16, 20, 24, 28, 32, 40 |
| Radii | 2, 4, 8, 12, 16, 20, 999. Embeds and media use 12 (`md`). |
| Borders | 1px (hairline) only. |
| Bluesky blue | `#006AFF` (`primary_500`, Light and Dark). Dim: `#0F73FF`. Links in Dark `#4291FF`, in Dim `#4D97FF`. |
| Backgrounds | Light `#FFFFFF`, Dim `#151D28`, Dark `#000000`. |
| Post | 42px round avatar, 10px gap, content starts 70px from the column edge. Hairline divider between posts. |
| Action bar | Reply, repost, like spread over max 320px; bookmark, share, menu on the right. 18px icons, `contrast_500` grey. Like turns pink `#EC4899`, repost green. |
| Icons | Central icon system by Iconists. **Not licensed to forks. deck can't copy them.** |

## 1. Typography

### Family

- `fontFamily: 'InterVariable'` (Android: static Inter weights). On web it is followed by `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji"` ([fonts.ts L8, L42-82](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/alf/fonts.ts#L42-L82)).
- Inter gets `font-variant: no-contextual` (plus `unicode` on web) to turn off contextual alternates ([fonts.ts L84-95](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/alf/fonts.ts#L84-L95)).
- The user can pick "system" font instead. Then letter spacing becomes 0.25 ([fonts.ts L96-107](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/alf/fonts.ts#L96-L107)).
- Font scale setting: −1 / 0 / +1 multiplies every size by 0.9375 / 1 / 1.0625 ([fonts.ts L10-17](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/alf/fonts.ts#L10-L17)).
- Inter ships under OFL 1.1 and forks may keep it with the notice ([ASSETS.md summary table](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/ASSETS.md)).

### Scale (alf `src/tokens.ts`)

| Token | Size | Token | Size |
| --- | --- | --- | --- |
| `_2xs` | 9.4 | `xl` | 18.8 |
| `xs` | 11.3 | `_2xl` | 20.6 |
| `sm` | 13.1 | `_3xl` | 24.3 |
| `md` | 15 | `_4xl` | 30 |
| `lg` | 16.9 | `_5xl` | 37.5 |

`fontSize` L16-27. It's a 1.125 ratio around 15. Line heights are multipliers: `tight` 1.15, `snug` 1.3, `relaxed` 1.5 (L29-33). Weights: `normal` 400, `medium` 500, `semiBold` 600, `bold` 700 (L45-50). `TRACKING = 0` (L1), applied by every `text_*` atom (alf `src/atoms/common.ts` L264-303).

Line height turns into whole pixels: `round(fontSize × multiplier)` ([typography.tsx L222-230](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/alf/typography.tsx#L222-L230)). The default `Text` is `text_sm` + `leading_snug` ([Typography.tsx L26-30](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/Typography.tsx#L26-L30)), so 13.1px / 17px unless overridden.

### Where each size goes

| Element | Style | Source |
| --- | --- | --- |
| Post body (feed) | 15px, snug → 15/20, colour `text` | [PostFeedItem.tsx L528-533](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/view/com/posts/PostFeedItem.tsx#L528-L533) |
| Display name | 15px, 600, tight (17px), max 70% width, one line | [PostMeta.tsx L91-113](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/view/com/util/PostMeta.tsx#L91-L113) |
| Handle | 15px, 400, `text_contrast_medium`, prefixed with a non-breaking space, shrinks first | [PostMeta.tsx L119-134](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/view/com/util/PostMeta.tsx#L119-L134) |
| Timestamp | 15px, `text_contrast_medium`, `· 5m`, 4px left padding, no wrap | [PostMeta.tsx L138-168](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/view/com/util/PostMeta.tsx#L138-L168) |
| "Reposted by" / "Pinned" | 13.1px, 500, `text_contrast_medium`, 13px icon | [PostFeedReason.tsx L80-118](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/view/com/posts/PostFeedReason.tsx#L80-L118) |
| "Replied to X" | 13.1px, `text_contrast_medium`, 12px corner-arrow icon | [PostRepliedTo.tsx L24-58](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/Post/PostRepliedTo.tsx#L24-L58) |
| Action counts | 13.1px (15px in thread "big" mode), 600 when active | [PostControlButton.tsx L126-143](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/PostControls/PostControlButton.tsx#L126-L143) |
| Thread anchor post | name 16.9px, body 16.9px, 42px avatar, big controls | [ThreadItemAnchor.tsx L300-393, L502](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/screens/PostThread/components/ThreadItemAnchor.tsx#L300-L393) |

Tabular figures (`tabular-nums`) appear only on video time, OTP input and a few counters, not on post counts (`grep tabular` in `src/`). Post text is clamped at 25 lines with "Show more" ([constants.ts L159](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/lib/constants.ts#L159)).

## 2. Palettes: Light, Dim, Dark

### How themes are built

alf `src/themes.ts` L232-270: Light uses `DEFAULT_PALETTE`. **Dark** is `invertPalette(DEFAULT_PALETTE)`. **Dim** is `invertPalette(DEFAULT_SUBDUED_PALETTE)`. `invertPalette` (alf `src/palette.ts` L263-329) mirrors each ramp: `contrast_0 ↔ contrast_1000`, `25 ↔ 975`, … `500` stays put. social-app uses exactly these ([src/alf/themes.ts L7-19](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/alf/themes.ts#L7-L19)).

So in every theme `contrast_0` is the background and `contrast_1000` is the text.

### Contrast ramp as rendered

| Step | Light | Dim | Dark | Role (alf `src/themes.ts` L134-202) |
| --- | --- | --- | --- | --- |
| 0 | `#FFFFFF` | `#151D28` | `#000000` | `bg` |
| 25 | `#F9FAFB` | `#1C2736` | `#111822` | `bg_contrast_25`, hover on action buttons |
| 50 | `#EFF2F6` | `#222E3F` | `#19222E` | post hover (at 0.5 / 0.45 / 0.4 opacity) |
| 100 | `#DCE2EA` | `#2C3A4E` | `#232E3E` | `border_contrast_low`, post divider |
| 200 | `#C0CAD8` | `#394960` | `#313F54` | `border_contrast_medium`, thread line (Dim, Dark) |
| 300 | `#A5B2C5` | `#485B75` | `#405168` | `border_contrast_high` |
| 400 | `#8798B0` | `#586C89` | `#526580` | `text_contrast_low` |
| 500 | `#667B99` | `#6F839F` | `#667B99` | action-bar icons and counts |
| 600 | `#526580` | `#8D9DB4` | `#8798B0` | |
| 700 | `#405168` | `#ABB8C9` | `#A5B2C5` | `text_contrast_medium` (handle, time, meta) |
| 800 | `#313F54` | `#C3CDDA` | `#C0CAD8` | |
| 900 | `#232E3E` | `#E2E7EE` | `#DCE2EA` | `text_contrast_high` |
| 950 | `#19222E` | `#F2F4F8` | `#EFF2F6` | |
| 975 | `#111822` | `#F9FAFB` | `#F9FAFB` | |
| 1000 | `#000000` | `#FFFFFF` | `#FFFFFF` | `text` |

Light and Dark values: alf `src/palette.ts` L138-152. Dim values: subdued palette L204-218, mirrored.

### Blue, green, red, pink

| | Light | Dim | Dark | Source |
| --- | --- | --- | --- | --- |
| `primary_500` (brand blue, buttons, bookmark active) | `#006AFF` | `#0F73FF` | `#006AFF` | palette.ts L160, L226 |
| `text_link` | `#006AFF` (`primary_500`) | `#4D97FF` | `#4291FF` | themes.ts L137-139: dark schemes use `primary_600`, which after inversion is the light ramp's `primary_400` |
| `positive_500` (repost active) | `#09B35E` | `#0AC266` | `#09B35E` | palette.ts L174, L240 |
| `negative_500` | `#E91646` | `#EB2452` | `#E91646` | palette.ts L188, L254 |
| `pink` (like active) | `#EC4899` | same | same | palette.ts L127 |
| `yellow` | `#FFC404` | same | same | palette.ts L128 |

Full ramps (25-975) for primary, positive and negative: `DEFAULT_PALETTE` L154-194, `DEFAULT_SUBDUED_PALETTE` L220-260.

The old blue `#0085ff` (`colors.blue3`) survives only in legacy code ([styles.ts L26](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/lib/styles.ts#L26)). Current Bluesky blue is `#006AFF`.

### Shadows

`0 2px 8px` (xs) to `0 10px 40px` (xl), black at 10% in Light and 40% in Dim/Dark (alf `src/themes.ts` L127-128, L203-227, L252-262).

## 3. Spacing, radii, borders

- **Space** (alf `src/tokens.ts` L3-14): `_2xs` 2, `xs` 4, `sm` 8, `md` 12, `lg` 16, `xl` 20, `_2xl` 24, `_3xl` 28, `_4xl` 32, `_5xl` 40.
- **Radius** (L35-43): `_2xs` 2, `xs` 4, `sm` 8, `md` 12, `lg` 16, `xl` 20, `full` 999.
- **Border width**: only 1 (alf `src/atoms/common.ts` L364-386). Native uses the hairline instead (`src/atoms/index.native.ts` L17-37). Media get an inset border of 0.5px on high-DPI web, `border_contrast_low` in Light, `border_contrast_high` at 60% opacity in Dim/Dark ([MediaInsetBorder.tsx L24-46](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/MediaInsetBorder.tsx#L24-L46)).
- **Motion**: colour/opacity transitions are 100ms `cubic-bezier(0.17, 0.73, 0.14, 1)` ([atoms.ts L97-121](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/alf/atoms.ts#L97-L121)).
- **Avatar shapes**: users and labelers are round. Feeds and lists are rounded squares, radius 8 above 32px, 3 at or below ([UserAvatar.tsx L112, L373-380](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/view/com/util/UserAvatar.tsx#L373-L380)).
- **Icon sizes**: `2xs` 8, `xs` 12, `sm` 16, `md` 20, `lg` 24, `xl` 28, `2xl` 32 ([icons/common.tsx L14-22](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/icons/common.tsx#L14-L22)).

## 4. Post anatomy (feed item)

Source: [PostFeedItem.tsx](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/view/com/posts/PostFeedItem.tsx).

```
|10|8|  avatar 42  |10|  content (flex 1)                         |15|
            ●          Name ✓  @handle · 5m
            │          post text 15/20
            │          [embed]
            │          ↩ 12   ⟲ 3   ♡ 40   …spacer…     🔖  ⇪  ⋯
```

- **Outer**: padding left 10, right 15; hairline top border in `contrast_100` (Light `#DCE2EA`, Dim `#2C3A4E`, Dark `#232E3E`), dropped for thread children; 8px bottom padding unless the post continues into a reply below (L296-307, L582-587; border colour from [lib/themes.ts](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/lib/themes.ts) L19, L284, L318).
- **Hover**: a fill of `bg_contrast_50` fades in at 0.5 (Light), 0.45 (Dim), 0.4 (Dark) opacity ([SubtleHover.tsx L14-40](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/SubtleHover.tsx#L14-L40)).
- **Reason row** ("Reposted by", "Pinned", "from feed"): sits above the avatar row, aligned to the content column; a 42px spacer column, gap 10, padding-left 8, 8px top padding. The 13px icon hangs left with margin-left −16 and margin-right 3 (L360-388; PostFeedReason.tsx L125-132).
- **Avatar column**: 42px avatar, padding left 8 and right 10, so text starts 70px from the item edge (L390-415, L598-601).
- **Thread lines**: 2px wide, centred under the avatar, grow to fill. Light `contrast_100` (`#DCE2EA`), Dim and Dark `contrast_200` (`#394960`, `#313F54`). 4px gap from the avatar (L362-375, L400-414, L588-593).
- **Header** ([PostMeta.tsx L64-176](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/view/com/util/PostMeta.tsx#L64-L176)): one row, 4px gaps, 4px bottom padding. `Name` `badges` `@handle` `· 5m` `(edited icon)`. Name and handle sit in one bottom-aligned group, handle truncates first.
- **Time format** ([useTimeAgo.ts L45-188](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/lib/hooks/useTimeAgo.ts#L45-L188)): `now`, `{n}s`, `{n}m`, `{n}h`, `{n}d`, `{n}mo` (months are 30 days), then the locale date from 360 days. Values round down. The tooltip shows the full date.
- **Body**: replied-to line, then alerts, then text with 2px bottom margin, then the embed with 4px bottom padding. Content gets 6px top margin inside the content hider (L520-576, L609-611).
- **Action bar** ([PostControls/index.tsx L182-331](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/PostControls/index.tsx#L182-L331)):
  - Row with `justify-between`, 12px gap, 2px top padding.
  - Left group, max width 320px: reply, repost, like, each `flex: 1`, left-aligned, plus an empty spacer. Shifted left by 6px so the reply icon lines up with the text.
  - Right group: bookmark, share, "…" menu. Gap 0 in compact mode, 4px by default, 8px on wider screens or in big mode (L395-407).
  - Each button: padding 5, 4px icon-to-count gap, round ghost button, `bg_contrast_25` on hover ([PostControlButton.tsx L40-60, L78-92](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/PostControls/PostControlButton.tsx#L40-L92)).
  - Icon 18px (22 in big mode). Icon and count colour `contrast_500`; active colour pink for like, `positive_500` for repost ([RepostButton.tsx L64](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/PostControls/RepostButton.tsx#L64)), `primary_500` for bookmark ([BookmarkButton.tsx L47](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/PostControls/BookmarkButton.tsx#L47)).
  - Counts are hidden at 0. Repost count = reposts + quotes. Like count rolls (CountWheel).
  - **Count format** ([util.ts L22-35](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/PostControls/util.ts#L22-L35)): `Intl` compact notation, truncated not rounded, one decimal below 10,000 and none above: `999`, `1.2K`, `9.9K`, `12K`, `1.5M`.

## 5. Media embeds

Dispatcher: [Embed/index.tsx L64-184](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/Post/Embed/index.tsx#L64-L184). Every media embed has 8px top margin.

### External link card ([ExternalEmbed/index.tsx L88-199](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/Post/Embed/ExternalEmbed/index.tsx#L88-L199))

- Box: radius 12, 1px border `border_contrast_low`, becoming `border_contrast_high` on hover. Overflow hidden.
- **With thumbnail**: full-width image at 1200:630 (`CARD_ASPECT_RATIO`, [constants.ts L23](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/lib/constants.ts#L23)), then a 1px border under it.
- Text block: 8px top, 12px sides, 3px gap. Title 15px, 600, snug, up to 3 lines (falls back to the URL). Description 13.1px, snug, up to 2 lines with a thumbnail and 4 without.
- Footer: a divider, then a row with a 12px globe icon and the domain at 11.3px, `text_contrast_medium` (globe `text_contrast_low`), 6px top and 8px bottom padding.
- **Without thumbnail**: same card minus the image and its border.
- YouTube, Spotify and similar get an inline player instead of the image ([ExternalPlayer.tsx](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/Post/Embed/ExternalEmbed/ExternalPlayer.tsx)).

### GIF (Tenor, KLIPY links)

Not a card: a bare media box, radius 12, black background, aspect ratio clamped to at least 1:2, inset border, play overlay. When paused, a 30% `bg_contrast_975` (Light) or `bg` (Dim/Dark) scrim ([Gif.tsx L53-104](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/Post/Embed/ExternalEmbed/Gif.tsx#L53-L104)).

### Images ([ImageEmbed.tsx](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/Post/Embed/ImageEmbed.tsx#L44-L51))

- **1 image** ([AutoSizedImage.tsx](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/images/AutoSizedImage.tsx#L44-L121)): keeps its own ratio, left-aligned, radius 12. On web the box is at most square (height ≤ width). In feeds a tall image is cropped at 1:2 and shows a small "fullscreen" badge. In the thread anchor it isn't cropped (up to 1:4).
- **2–4 images** ([ImageLayoutGrid.tsx L32-210](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/images/ImageLayoutGrid.tsx#L32-L210)): outer radius 12 with inner corners squared off; gap 4px (2px in a quote on phones).
  - 2: two squares side by side.
  - 3: one square on the left, two stacked on the right in a square.
  - 4: 2×2 of 3:2 tiles.
- **ALT badge**: bottom-right, 4px inset, radius 8, padding 4, `bg_contrast_25` at 0.8 opacity, "ALT" in 8px bold ([ImageLayoutGridItem.tsx L115-140](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/images/ImageLayoutGridItem.tsx#L115-L140)).
- **Gallery (new)**: a new `app.bsky.embed.gallery` embed allows more than 4 images and renders as a horizontal carousel. Images posts also use it when the `PostGalleryEmbedEnable` flag is on (ImageEmbed.tsx L24, L44-51). Items are a fixed height and their own width, ratio clamped between 2:3 and 3:2. (I didn't check the gap between items, which `GalleryPrimitive` sets, or the `GalleryBleed` / `maybeApplyGalleryOffsetStyles` wrappers that let the carousel extend past the content column.) Height 300px on desktop, 260 tablet, 200 phone; inside quotes 220/190/150 ([Gallery/const.ts](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/images/Gallery/const.ts), [Gallery/utils.ts L21-72](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/images/Gallery/utils.ts#L21-L72)).

### Video ([VideoEmbed/index.web.tsx L182-313](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/Post/Embed/VideoEmbed/index.web.tsx#L182-L313))

Same constrained box as a single image (radius 12, at most square on web, cropped at 1:2), 4px top padding, inset border. Portrait video renders at its own ratio unless it is taller than 1:2, unknown, or would be too narrow for the controls; then it is full width with black bars.

## 6. Record embeds

Dispatcher: [Embed/index.tsx L228-317](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/Post/Embed/index.tsx#L228-L317). Record-with-media renders the media first, then the record (L84-95).

- **Quote post** (L323-500): box radius 12, 1px `border_contrast_low` (`border_contrast_high` on hover), padding 12, 8px top margin, subtle hover fill. Inside: the same header as a post but with a **16px avatar** on the left and links disabled (L395-404), then text 15px up to 20 lines (L413-424), then the quoted post's own embed. A quote inside a quote is not shown. "Post was edited after being quoted" in 13.1px `text_contrast_medium` (L444-445).
- **Feed card** ([FeedEmbed.tsx L20-31](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/Post/Embed/FeedEmbed.tsx#L20-L31)): border, radius 12, padding 8. 48px rounded-square avatar, 8px gap, title 15px 600 one line, "Feed by @handle" 13.1px `text_contrast_medium` ([FeedCard.tsx L127-176](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/FeedCard.tsx#L127-L176)).
- **List card** ([ListEmbed.tsx L18-21](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/Post/Embed/ListEmbed.tsx#L18-L21)): border, **radius 8**, padding 12. Same title/byline layout: "List by @handle" or "Moderation list by @handle" ([ListCard.tsx L128-150](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/ListCard.tsx#L128-L150)).
- **Starter pack card** ([StarterPackCard.tsx L154-181](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/StarterPack/StarterPackCard.tsx#L154-L181)): border, radius 8, overflow hidden. 1200:630 OG image on top, then padding 8 horizontal and 12 vertical: 40px starter-pack icon (sky gradient), name 15px 600 up to 2 lines, "Starter Pack by @handle", description up to 3 lines, and "N users have joined!" once 50 or more (L50-86).
- **Blocked / not found / detached** ([PostPlaceholder.tsx](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/src/components/Post/Embed/PostPlaceholder.tsx)): one row, 18px info-circle icon, 4px gap, legacy `lg` text, 1px `border_contrast_low`, **radius 8**, padding 14, 8px top margin. Labels: "Blocked", "Deleted" (not found), "Removed by author" or "Removed by you" (detached) (index.tsx L275-317).
- **Labeler** embeds render nothing (L256-259).

## 7. Icons and licence

- **Source**: the UI glyphs are from the **Central icon system by Iconists (David & Storm GbR)**. SVGs live in `assets/icons/ui/` (278 files), named by style, such as `Reply_Stroke2_Corner0_Rounded`, and are generated into `src/components/icons/` (`pnpm icons:generate`). The action bar uses `Reply_Stroke2_Corner0_Rounded`, `Repost_Stroke2_Corner3_Rounded` and a custom animated heart.
- **Licence**: [ASSETS.md L52-60](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/ASSETS.md#L52-L60) and [assets/icons/README.md](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/assets/icons/README.md) say Bluesky licenses them for its own products only, and *"it does not include the right to pass any rights to the icons on to you"*. They are expressly **not** under the repo's MIT licence. The fork checklist says "Source your own UI icons" ([ASSETS.md L174-180](https://github.com/bluesky-social/social-app/blob/740917fdea106999d6534981b7ddac14f51d275f/ASSETS.md#L174-L180)).
- The notice was added in August 2026 and says it records rights Bluesky "never held" (L11, L194). So older copies of these icons were never MIT either.
- **Verdict for deck: don't copy them.** Options: buy a Central licence from iconists.co, or use an openly licensed set. deck already ships Material Icons (`ic` set, Apache-2.0) in `app/com/icons/`.
- Also off-limits: the butterfly logo, app icons, favicons and other Bluesky marks (ASSETS.md section 3). ASSETS.md L103 also warns that "shipping an app that looks like Bluesky" is a copycat problem under app-store rules. That is about native app stores; deck is a web app, but it is worth keeping the branding distinct.
- Allowed: Inter (OFL 1.1, keep the notice), country flags (MIT), Material Icons (Apache-2.0).
