# Contrast of the decided palettes and accents

Research for [bmsimp/deck#136](https://github.com/bmsimp/deck/issues/136) (child of map [#126](https://github.com/bmsimp/deck/issues/126)), 2026-12-17.

Sources:

- **Values under test**: `app/com/styles/theme.css` on [`prototype/129-themes`](https://github.com/bmsimp/deck/blob/ddaeb17d/app/com/styles/theme.css) at `ddaeb17d`, as decided in the [#129 resolution](https://github.com/bmsimp/deck/issues/129). Accent values come from its `[data-accent]` blocks. The `.is-dark` blocks apply in both Dim and Dark, because `:root.is-dark[data-accent=…]` is more specific than `:root[data-theme=…]`. Bluesky blue has no accent block, so it takes each theme's own values.
- **Thresholds**: [WCAG 2.2](https://www.w3.org/TR/WCAG22/) [1.4.3 Contrast (Minimum)](https://www.w3.org/TR/WCAG22/#contrast-minimum) (4.5:1 text, 3:1 large text) and [1.4.11 Non-text Contrast](https://www.w3.org/TR/WCAG22/#non-text-contrast) (3:1 for "visual information required to identify user interface components and states" and "parts of graphics required to understand the content").
- **Formulas**: the WCAG 2.2 definitions of [relative luminance](https://www.w3.org/TR/WCAG22/#dfn-relative-luminance) (sRGB, 0.04045 threshold, `L = 0.2126 R + 0.7152 G + 0.0722 B`) and [contrast ratio](https://www.w3.org/TR/WCAG22/#dfn-contrast-ratio) (`(L1 + 0.05) / (L2 + 0.05)`).
- **Rounding**: [Understanding 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) says the ratios are thresholds and "the computed values should not be rounded (e.g., 4.499:1 would not meet the 4.5:1 threshold)". All ratios below are **truncated** to two decimals, so a shown 4.49 means it fails.
- **Boundaries and decoration**: [Understanding 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html).
- **Ramps for the fixes**: Bluesky's `contrast`, `primary`, `positive` and `negative` ramps from [`@bsky.app/alf@0.2.2` `src/palette.ts`](https://unpkg.com/@bsky.app/alf@0.2.2/src/palette.ts) (`DEFAULT_PALETTE` for Light and Dark, `DEFAULT_SUBDUED_PALETTE` for Dim, both mirrored by `invertPalette` for the dark themes). The five other accents and `--like` are Tailwind colours, so their ramps come from [`tailwindcss@3.4.18` `src/public/colors.js`](https://unpkg.com/tailwindcss@3.4.18/src/public/colors.js) (deck depends on `^3.4.18`): classic is `blue`, violet `violet`, green `emerald`, orange `orange`, pink and like `pink`.
- **Usage**: `git grep` on the prototype branch, to see which tokens actually sit behind text.

Ratios were computed with a small Python script (kept outside the repo) that implements the two WCAG definitions above. Semi-transparent fills were composited over `--background` first.

**Step names.** For the Bluesky ramps, step names are as *rendered in that theme* (after `invertPalette`), the same naming as the #129 table. In Dim and Dark the inversion flips the ramp, so Dim's `primary_400` (`#0661E0`) is *darker* than its `primary_500`. Hex values are given everywhere, so nothing depends on the naming.

## Short answer

Body and muted text pass everywhere, Dim's muted text included (6.82:1 on `--muted`). The lowest is Light's `--muted-fg` on the row hover fill, 6.58:1. The failures are in the coloured tokens:

| # | Theme | What fails | Now | Suggested value |
| --- | --- | --- | --- | --- |
| 1 | Light | `--positive` (repost, success), as text **and** as icon | `#09B35E` 2.76 | `#036D38` positive_700 (6.46). Icon-only minimum: `#04904A` positive_600 (4.12) |
| 2 | Light | `--negative` as text (misses by a hair) | `#E91646` 4.49 | `#CA123D` negative_600 (5.72) |
| 3 | Dim | `--negative` as text | `#EB2452` 3.96 | `#F76486` negative_600 (5.75) |
| 4 | Light | `--like` as text (the like count turns pink too) | `#EC4899` 3.53 | `#DB2777` pink-600 (4.59) |
| 5 | All | `--input` border of text fields | 2.94 / 1.85 / 1.97 | Light `#667B99` contrast_500 (4.32). Dim `#586C89` contrast_400 (3.16), or `#6F839F` contrast_500 (4.37) if inputs ever sit on `--muted`. Dark `#526580` contrast_400 (3.53), or `#667B99` contrast_500 (4.85) |
| 6 | Dim | Bluesky blue button: white on `#0F73FF` (Bluesky's own Dim value fails too) | 4.27 | button `#0661E0` primary_400 (5.53), hover `#0A52B8` primary_300 (7.21) |
| 7 | Dim, Dark | White text on the five Tailwind accents' dark-theme buttons (the 500 steps) | 2.53 to 4.23 | Use the Light pair in every theme: classic `#2563EB`/`#1D4ED8`, violet `#7C3AED`/`#6D28D9`, pink `#DB2777`/`#BE185D` |
| 8 | All | Green and orange buttons (600 steps in Light, 500/600 in dark) | 2.53 to 3.76 | green `#047857` emerald-700 (5.48) with hover `#065F46` emerald-800 (7.68). Orange `#C2410C` orange-700 (5.17) with hover `#9A3412` orange-800 (7.30) |
| 9 | Light | Hover on a selected filter chip, `hover:bg-accent-dark/80` (white over 80 % of the hover shade) | 3.72 to 4.45 for 5 accents | Use an opaque hover: selected `bg-accent`, hover `bg-accent-dark` |
| 10 | Dim | Accent as text: Bluesky blue `#0F73FF` (3.97), violet `#8B5CF6` (4.00) | | Use `--link` for every accent-coloured text and indicator on the background (see below) |
| 11 | Light | Accent as text: green `#059669` (3.76), orange `#EA580C` (3.55) | | Same: `--link` (already `#047857` / `#C2410C`) |

Below 3:1 but **exempt**: the dividers in all three themes and the column gutter. Dim's gutter `#0E141C` is 1.09:1 against `--background`, which is close to invisible. Suggestion: Dim's `contrast_50` `#222E3F` (1.24), which follows the Dark rule of a gutter slightly lighter than the background.

## Which thresholds apply

- **Text**: 4.5:1. Large text needs only 3:1, but large means "at least 18 point or 14 point bold" ([definition](https://www.w3.org/TR/WCAG22/#dfn-large-scale)). 18pt is 24px and 14pt is about 18.67px. **15px semibold does not qualify**: it is too small at any weight, and 600 is not normally treated as bold anyway. deck's sizes (`text-de` 13px, `text-sm` 14px, `text-base` 16px) are all normal text, so 4.5:1 applies to post text, names, handles, timestamps, counts and button labels.
- **Icons and UI parts**: 3:1 against adjacent colours (1.4.11). That covers the active like and repost icons, check marks, focus rings, progress-bar fills and tab underlines.
- **Counts next to icons are text.** `Post.tsx` puts `text-like` and `text-positive` on the whole button, so the count gets the colour too and needs 4.5:1. Only the icon alone could get by with 3:1.
- **Boundaries**: 1.4.11 does not require a visible hit-area boundary when a control "has visible content (such as text or an icon)". A boundary "is only required when there is no other visual way to identify the presence of the control". Graphics "for aesthetic purposes" are exempt.
  - **The input border carries meaning.** `input.ts`, `textarea.ts`, `select.ts` and `SelectInput.tsx` draw text fields as `bg-transparent` or `bg-background` with a `border-input` outline, so an empty field is only its border. Understanding 1.4.11's own example is a text input whose border "must meet 3:1".
  - Outline buttons (`button.ts` `outline`, `boxed-icon-button.ts`) also use `border-input`, but they carry a text or icon label, so their border is exempt.
  - **Dividers are decorative.** Lines between posts, list rows and menu items separate content that is already identified by its avatar, name and text.
  - **The column gutter** (`--background-dark`, `DecksView.tsx` `gap-1 px-1`) separates columns. Each column is identified by its header and content, so the gutter is not *required*, and 3:1 is advisory only. It still decides whether columns read as separate, so the ratios are reported.
- **`--hinted`** is used only as `dark:bg-hinted/50`, the scrim behind dialogs and pane overlays (`DialogOverlay.tsx`, `PaneContextProvider.tsx`). Dialogs paint their own `bg-background`, so no text sits on `--hinted`, and it was not tested as a text fill.
- The "hover fill" rows are `--secondary` at 30 % over `--background`, the `hover:bg-secondary/30` used on rows and outline buttons.

## Results per theme

The positive and negative rows are text on `--background` (4.5) and icon on `--background` (3).
#### Light

| Pair | Ratio | Needs | Nearest passing step |
| --- | --- | --- | --- |
| --primary text on --background (`#000000` on `#FFFFFF`) | 21.00 | 4.5 |  |
| --primary text on --muted (`#000000` on `#EFF2F6`) | 18.70 | 4.5 |  |
| --muted-fg text on --background (`#405168` on `#FFFFFF`) | 8.09 | 4.5 |  |
| --muted-fg text on --muted (`#405168` on `#EFF2F6`) | 7.20 | 4.5 |  |
| --muted-fg text on hover fill (--secondary/30) (`#405168` on `#E4E8EE`) | 6.58 | 4.5 |  |
| --secondary-fg text on hover fill (--secondary/30) (`#232E3E` on `#E4E8EE`) | 11.14 | 4.5 |  |
| --positive text on --background (`#09B35E` on `#FFFFFF`) | 2.75 **fail** | 4.5 | positive_700 `#036D38` (6.46:1) |
| --positive icon on --background (`#09B35E` on `#FFFFFF`) | 2.75 **fail** | 3 | positive_600 `#04904A` (4.12:1) |
| --negative text on --background (`#E91646` on `#FFFFFF`) | 4.49 **fail** | 4.5 | negative_600 `#CA123D` (5.72:1) |
| --negative icon on --background (`#E91646` on `#FFFFFF`) | 4.49 | 3 |  |
| --like text on --background (`#EC4899` on `#FFFFFF`) | 3.52 **fail** | 4.5 | pink-600 `#DB2777` (4.59:1) |
| --like icon on --background (`#EC4899` on `#FFFFFF`) | 3.52 | 3 |  |
| --input border vs --background (`#8798B0` on `#FFFFFF`) | 2.93 **fail** | 3 | contrast_500 `#667B99` (4.32:1) |
| --divider vs --background (`#A5B2C5` on `#FFFFFF`) | 2.14 (under 3, exempt) | 3 | contrast_500 `#667B99` (4.32:1) |
| --background-dark gutter vs --background (column) (`#A5B2C5` on `#FFFFFF`) | 2.14 (under 3, exempt) | 3 |  |

#### Dim

| Pair | Ratio | Needs | Nearest passing step |
| --- | --- | --- | --- |
| --primary text on --background (`#FFFFFF` on `#151D28`) | 16.95 | 4.5 |  |
| --primary text on --muted (`#FFFFFF` on `#222E3F`) | 13.72 | 4.5 |  |
| --muted-fg text on --background (`#ABB8C9` on `#151D28`) | 8.42 | 4.5 |  |
| --muted-fg text on --muted (`#ABB8C9` on `#222E3F`) | 6.81 | 4.5 |  |
| --muted-fg text on hover fill (--secondary/30) (`#ABB8C9` on `#24303F`) | 6.64 | 4.5 |  |
| --secondary-fg text on hover fill (--secondary/30) (`#E2E7EE` on `#24303F`) | 10.76 | 4.5 |  |
| --positive text on --background (`#0AC266` on `#151D28`) | 7.20 | 4.5 |  |
| --positive icon on --background (`#0AC266` on `#151D28`) | 7.20 | 3 |  |
| --negative text on --background (`#EB2452` on `#151D28`) | 3.96 **fail** | 4.5 | negative_600 `#F76486` (5.75:1) |
| --negative icon on --background (`#EB2452` on `#151D28`) | 3.96 | 3 |  |
| --like text on --background (`#EC4899` on `#151D28`) | 4.80 | 4.5 |  |
| --like icon on --background (`#EC4899` on `#151D28`) | 4.80 | 3 |  |
| --input border vs --background (`#394960` on `#151D28`) | 1.85 **fail** | 3 | contrast_400 `#586C89` (3.16:1) |
| --divider vs --background (`#2C3A4E` on `#151D28`) | 1.47 (under 3, exempt) | 3 | contrast_400 `#586C89` (3.16:1) |
| --background-dark gutter vs --background (column) (`#0E141C` on `#151D28`) | 1.09 (under 3, exempt) | 3 |  |

#### Dark

| Pair | Ratio | Needs | Nearest passing step |
| --- | --- | --- | --- |
| --primary text on --background (`#FFFFFF` on `#000000`) | 21.00 | 4.5 |  |
| --primary text on --muted (`#FFFFFF` on `#19222E`) | 16.03 | 4.5 |  |
| --muted-fg text on --background (`#A5B2C5` on `#000000`) | 9.77 | 4.5 |  |
| --muted-fg text on --muted (`#A5B2C5` on `#19222E`) | 7.46 | 4.5 |  |
| --muted-fg text on hover fill (--secondary/30) (`#A5B2C5` on `#13181F`) | 8.29 | 4.5 |  |
| --secondary-fg text on hover fill (--secondary/30) (`#DCE2EA` on `#13181F`) | 13.67 | 4.5 |  |
| --positive text on --background (`#09B35E` on `#000000`) | 7.62 | 4.5 |  |
| --positive icon on --background (`#09B35E` on `#000000`) | 7.62 | 3 |  |
| --negative text on --background (`#E91646` on `#000000`) | 4.66 | 4.5 |  |
| --negative icon on --background (`#E91646` on `#000000`) | 4.66 | 3 |  |
| --like text on --background (`#EC4899` on `#000000`) | 5.95 | 4.5 |  |
| --like icon on --background (`#EC4899` on `#000000`) | 5.95 | 3 |  |
| --input border vs --background (`#313F54` on `#000000`) | 1.96 **fail** | 3 | contrast_400 `#526580` (3.53:1) |
| --divider vs --background (`#232E3E` on `#000000`) | 1.53 (under 3, exempt) | 3 | contrast_400 `#526580` (3.53:1) |
| --background-dark gutter vs --background (column) (`#19222E` on `#000000`) | 1.30 (under 3, exempt) | 3 |  |

#### Accents

| Accent | Theme | accent / hover / link | link text (4.5) | accent text (4.5) | accent non-text (3) | white on accent (4.5) | white on accent-dark (4.5) | white on accent-dark/80 (4.5) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| bluesky | light | `#006AFF` / `#0059D6` / `#006AFF` | 4.66 | 4.66 | 4.66 | 4.66 | 6.17 | 4.21 **fail** |
| bluesky | dim | `#0F73FF` / `#0661E0` / `#4D97FF` | 5.80 | 3.97 **fail**; fix primary_600 `#4D97FF` (5.80:1) | 3.97 | 4.27 **fail**; fix primary_400 `#0661E0` (5.53:1) | 5.53 | 7.07 |
| bluesky | dark | `#006AFF` / `#0059D6` / `#4291FF` | 6.72 | 4.50 | 4.50 | 4.66 | 6.17 | 8.43 |
| classic | light | `#2563EB` / `#1D4ED8` / `#2563EB` | 5.16 | 5.16 | 5.16 | 5.16 | 6.70 | 4.44 **fail** |
| classic | dim | `#3B82F6` / `#2563EB` / `#60A5FA` | 6.67 | 4.61 | 4.61 | 3.67 **fail**; fix blue-600 `#2563EB` (5.16:1) | 5.16 | 6.63 |
| classic | dark | `#3B82F6` / `#2563EB` / `#60A5FA` | 8.25 | 5.70 | 5.70 | 3.67 **fail**; fix blue-600 `#2563EB` (5.16:1) | 5.16 | 7.24 |
| violet | light | `#7C3AED` / `#6D28D9` / `#7C3AED` | 5.69 | 5.69 | 5.69 | 5.69 | 7.10 | 4.76 |
| violet | dim | `#8B5CF6` / `#7C3AED` / `#A78BFA` | 6.23 | 4.00 **fail**; fix violet-400 `#A78BFA` (6.23:1) | 4.00 | 4.23 **fail**; fix violet-600 `#7C3AED` (5.69:1) | 5.69 | 7.28 |
| violet | dark | `#8B5CF6` / `#7C3AED` / `#A78BFA` | 7.71 | 4.95 | 4.95 | 4.23 **fail**; fix violet-600 `#7C3AED` (5.69:1) | 5.69 | 7.88 |
| green | light | `#059669` / `#047857` / `#047857` | 5.48 | 3.76 **fail**; fix emerald-700 `#047857` (5.48:1) | 3.76 | 3.76 **fail**; fix emerald-700 `#047857` (5.48:1) | 5.48 | 3.74 **fail** |
| green | dim | `#10B981` / `#059669` / `#34D399` | 8.82 | 6.68 | 6.68 | 2.53 **fail**; fix emerald-700 `#047857` (5.48:1) | 3.76 **fail**; fix emerald-700 `#047857` (5.48:1) | 5.06 |
| green | dark | `#10B981` / `#059669` / `#34D399` | 10.92 | 8.27 | 8.27 | 2.53 **fail**; fix emerald-700 `#047857` (5.48:1) | 3.76 **fail**; fix emerald-700 `#047857` (5.48:1) | 5.49 |
| orange | light | `#EA580C` / `#C2410C` / `#C2410C` | 5.17 | 3.55 **fail**; fix orange-700 `#C2410C` (5.17:1) | 3.55 | 3.55 **fail**; fix orange-700 `#C2410C` (5.17:1) | 5.17 | 3.72 **fail** |
| orange | dim | `#F97316` / `#EA580C` / `#FB923C` | 7.49 | 6.05 | 6.05 | 2.80 **fail**; fix orange-700 `#C2410C` (5.17:1) | 3.55 **fail**; fix orange-700 `#C2410C` (5.17:1) | 4.93 |
| orange | dark | `#F97316` / `#EA580C` / `#FB923C` | 9.27 | 7.49 | 7.49 | 2.80 **fail**; fix orange-700 `#C2410C` (5.17:1) | 3.55 **fail**; fix orange-700 `#C2410C` (5.17:1) | 5.25 |
| pink | light | `#DB2777` / `#BE185D` / `#DB2777` | 4.59 | 4.59 | 4.59 | 4.59 | 6.03 | 4.45 **fail** |
| pink | dim | `#EC4899` / `#DB2777` / `#F472B6` | 6.40 | 4.80 | 4.80 | 3.52 **fail**; fix pink-600 `#DB2777` (4.59:1) | 4.59 | 6.21 |
| pink | dark | `#EC4899` / `#DB2777` / `#F472B6` | 7.92 | 5.95 | 5.95 | 3.52 **fail**; fix pink-600 `#DB2777` (4.59:1) | 4.59 | 6.59 |

The accent table covers all six accents in all three themes. "Accent non-text" is `--accent` used as a focus ring (`outline-accent` on every input), progress-bar fill, tab underline, check mark or unread dot on `--background`. "Accent-dark/80" is `FilterBar.tsx`'s selected chip on hover, composited over `--background`.

## Fixes

### Accent buttons: one passing pair per accent, every theme

White text needs a darker fill than the dark themes use now. The simplest rule is to give every accent the same button and hover pair in all three themes, and to keep the per-theme lightness in `--link`:

| Accent | `--accent` (button) | `--accent-dark` (hover) | White on button / hover | Light `--link` | Dim/Dark `--link` (unchanged) |
| --- | --- | --- | --- | --- | --- |
| Bluesky blue, Light and Dark | `#006AFF` primary_500 | `#0059D6` | 4.66 / 6.17 | `#006AFF` | Dark `#4291FF` |
| Bluesky blue, Dim | `#0661E0` (Dim primary_400) | `#0A52B8` (Dim primary_300) | 5.53 / 7.21 | | `#4D97FF` |
| classic | `#2563EB` blue-600 | `#1D4ED8` blue-700 | 5.16 / 6.70 | `#2563EB` | `#60A5FA` |
| violet | `#7C3AED` violet-600 | `#6D28D9` violet-700 | 5.69 / 7.10 | `#7C3AED` | `#A78BFA` |
| green | `#047857` emerald-700 | `#065F46` emerald-800 | 5.48 / 7.68 | `#047857` | `#34D399` |
| orange | `#C2410C` orange-700 | `#9A3412` orange-800 | 5.17 / 7.30 | `#C2410C` | `#FB923C` |
| pink | `#DB2777` pink-600 | `#BE185D` pink-700 | 4.59 / 6.03 | `#DB2777` | `#F472B6` |

Every `--link` value passes as text on its background (lowest: pink in Light, 4.59). The trade-off is that a darker fill is weaker as a **non-text indicator on a dark background**. As a focus ring on Dim, violet-600 gives 2.97 (fails), green-700 3.09, Dim blue `#0661E0` 3.06 and classic-600 3.28. So:

- **Use `--link`, not `--accent`, for anything accent-coloured that sits on the background**: link-like text (`text-accent` in `interactive.ts` "load more" rows, "Continue thread", "Show parent post", "Hot", composer mentions), check marks, the verified badge, notification icons, focus rings (`outline-accent`), progress bars, the emoji-picker tab underline and the unread dot. `--link` clears 5.4:1 on Dim and Dark for every accent. Only fills behind white text keep `--accent` and `--accent-dark`. That is message bubbles, count badges, the starter-pack tile, the selected filter chip and `::selection`.
- **Filter chip hover** (`FilterBar.tsx`): replace `bg-accent-dark … hover:bg-accent-dark/80` with an opaque `bg-accent hover:bg-accent-dark`. The /80 tint drops under 4.5 on white for five of the six accents.
- The alternative is to keep the lighter dark-theme fills and put dark text (`--primary-fg`) on them, for example black on `#10B981` is about 8:1. That looks unlike Bluesky, which uses white on its buttons, so it is not the recommendation.

### Status colours

| Token | Light | Dim | Dark |
| --- | --- | --- | --- |
| `--positive` | `#036D38` positive_700 (6.46), was `#09B35E` | keep `#0AC266` (7.20) | keep `#09B35E` (7.62) |
| `--negative` | `#CA123D` negative_600 (5.72), was `#E91646` | `#F76486` negative_600 (5.75), was `#EB2452` | keep `#E91646` (4.67) |
| `--like` | `#DB2777` pink-600 (4.59), was `#EC4899` | keep `#EC4899` (4.81) | keep `#EC4899` (5.95) |

- If Light `--positive` should stay closer to Bluesky's green, `#04904A` (positive_600, 4.12) passes for the repost icon but not for its count or for success text. The ~120 `green-*` classes moving to `positive` include success text, so `#036D38` is the safe single value.
- Bluesky itself ships `#09B35E` and `#EC4899` on white for active repost and like. These are the same failures, so matching Bluesky here means failing AA.
- **Danger button.** `button.ts` `danger` is `bg-red-600 text-primary`. Once it moves to `--negative`, white text on the negative fill misses 4.5 in every theme: 4.49 on `#E91646`, 4.28 on Dim's `#EB2452`. Give the button its own darker fill: `#CA123D` in Light and Dark (white 5.72), `#D81341` in Dim (white 5.13), with white text.

### Lines

| Token | Light | Dim | Dark | Verdict |
| --- | --- | --- | --- | --- |
| `--input` (required, 3:1) | `#8798B0` 2.94, use `#667B99` (4.32; 3.85 on `--muted`) | `#394960` 1.85, use `#586C89` (3.16; 2.56 on `--muted`) or `#6F839F` (4.37; 3.54 on `--muted`) | `#313F54` 1.97, use `#526580` (3.53; 2.70 on `--muted`) or `#667B99` (4.85; 3.70 on `--muted`) | **Fails today** |
| `--divider` (decorative) | `#A5B2C5` 2.15 | `#2C3A4E` 1.47 | `#232E3E` 1.53 | Exempt. Light's 300 is already much stronger than Bluesky's 1.30 |
| `--background-dark` gutter (advisory) | `#A5B2C5` 2.15 | `#0E141C` **1.09** | `#19222E` 1.31 | Exempt, but Dim's is nearly invisible. Suggest Dim `#222E3F` (contrast_50, 1.24), the same rule as Dark |

The Dim gutter has no on-ramp option *darker* than `--background`, because the background is the ramp's end (`contrast_0`). Going lighter, `contrast_25` `#1C2736` gives 1.12 and `contrast_50` `#222E3F` gives 1.24. `#222E3F` is also Dim's `--muted`, which matches what Dark does (gutter = `--muted` = contrast_50).

## What this means for the open tickets

- **#129 build (theme picker)**: apply the accent pairs, status colours and input values above. Add a rule that accent-coloured text, icons, rings and indicators use `link`, and fills behind white text use `accent`. Fix the filter-chip hover and give the danger button its own fill.
- **#130 post layout**:
  - Display name, handle, timestamp and counts are all normal-size text (15px semibold is not large), so each needs 4.5:1.
  - Bluesky's action-bar grey is `contrast_500`: Light `#667B99` 4.32, Dim `#6F839F` 4.37, Dark `#667B99` 4.85. As **count text** that fails in Light and Dim. Use `--muted-fg` (contrast_700) for counts and icons, or `contrast_500` for the icons only (it passes 3:1).
  - Active like and repost colour the count too, so use the Light `--like` and `--positive` fixes.
  - Thread lines and the post divider are decorative.
- **#131 media embeds**:
  - Link-card domain and description text in `--muted-fg` pass in every theme (6.58 or more).
  - Card borders (`border_contrast_low`) are decorative, because the card content identifies the card.
  - Bluesky's ALT badge is 8px bold text on `bg_contrast_25` at 0.8 opacity over the image, so its contrast depends on the image. If deck copies it, give it an opaque background and a size of at least `text-de`.
- **#132 record embeds**: quote, feed, list and starter-pack card borders are decorative. Bylines and "Post was edited" in `--muted-fg` pass. The placeholder icons (blocked, deleted) are information-bearing, so use `--muted-fg`, not a 400/500 grey.
- **#135 font size setting**: no change to any verdict. Bluesky's scale steps (×0.9375 / ×1.0625 of 15px) give 14 to 16px, never large text, so no size setting relaxes the 4.5:1 rule. Body text has to pass at every setting.

## Not covered

- Checkbox, radio and switch outlines, and the disabled states. Inactive components are exempt under 1.4.11.
- Text over images and video (ALT badge, video controls).
- The old palettes (`old-light`, `old-dark`) that the prototype kept for comparison.
