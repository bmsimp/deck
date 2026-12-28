# Atmosdeck

A multi-account, column-based Bluesky client. One person signs in to several accounts and views them side by side.

## Language

### Settings

**Account preferences**:
The settings Bluesky stores for one account and shares with every app that account uses. Each signed-in account has its own.
_Avoid_: Server settings, synced settings, global preferences

**Device settings**:
The settings kept only in this browser and shared by every signed-in account.
_Avoid_: Local preferences, global settings

**Color mode**:
Whether Deck is light or dark: System (follows the operating system), Light or Dark. It is a device setting.
_Avoid_: Theme (that's the family of colours), appearance

**Theme**:
Which family of colours Deck uses: Golden hour (Atmosdeck's own, the default) or Bluesky. Both come in light and dark, following the color mode. It is a device setting.
_Avoid_: Look (only its name in the code), skin, color mode

**Dark theme**:
Which dark palette the Bluesky theme uses whenever the color mode resolves to dark: Dim (dark blue-grey, the default) or Dark (black). It is a device setting.
_Avoid_: Dark mode (that's the color mode)

**Accent**:
The colour of links, focus rings and indicators in the Bluesky theme (Golden hour is always amber): Bluesky blue (the default), classic blue, violet, green, orange or pink. It is a device setting.
_Avoid_: Theme colour, brand colour

**Font size**:
How big text is: Smaller, Default or Larger, Bluesky's 0.9375, 1 and 1.0625 times. It scales text only; avatars, spacing, icons and column widths stay the same. It is a device setting, and a column override.
_Avoid_: Zoom, text scale

**Density**:
How tightly a column's items are spaced: Comfortable (the default) or Compact. It changes spacing and avatar sizes only, never text, and is separate from font size. It is a device setting, and a column override.
_Avoid_: Compact mode, spacing

### Columns

**Column override**:
A column setting that replaces the app setting for that one column while it isn't "Same as app". Column width, font size and density work this way. It covers everything inside the column; hover cards, menus, the composer and dialogs follow the app setting.

**Post type filter**:
A column's choice to show only posts with photos, videos, links or quotes. It belongs to one column.
_Avoid_: Content filter, media filter

**Grid view**:
A column shown as thumbnails of its photos and videos instead of full posts.
_Avoid_: Gallery mode (a gallery is a post with many images)

**Auto-load**:
A column taking in posts or notifications newer than its top one by itself, every 30 seconds while the page is visible.
_Avoid_: Auto-refresh, live mode

**Modifier click**:
Ctrl/Cmd+click, middle-click or Ctrl/Cmd+Enter on an internal link. It opens the target as a new column after the current one instead of in the overlay.

### People

**Starter pack**:
A named set of people, with up to three feeds, that its creator shares so others can follow them all at once.
_Avoid_: Starter list, follow pack

**Profile hover card**:
A card with someone's profile that floats over the deck while the mouse rests on a link to them. It loads, and follows, as the account of the column the link is in.
_Avoid_: Profile preview, popover

**Orphan list member**:
A `listitem` record in a list owner's repo that the AppView's `getList` doesn't return, usually because the account is gone (deactivated, suspended or deleted). If the AppView still returns a profile for it, it isn't an orphan. Pruning deletes these records.
_Avoid_: Dead member, stale list item

### Feeds

**Saved feed**:
A feed, list or the Following timeline that one account keeps in its Bluesky preferences. It isn't a column until it's added to a deck.

**Pinned feed**:
A saved feed that the account shows as a tab in the official app.
_Avoid_: Favorite feed

### Posts

**Edit history**:
The versions of a post that Bluesky accepted, from the original to the current one.
_Avoid_: Version history, revisions

**Edit window**:
The five minutes after a post is published during which Bluesky accepts one edit to it.
_Avoid_: Grace period

**Viewer**:
The full-window layer that shows a post's images or plays its video over the deck.
_Avoid_: Lightbox, theater mode

### Composing

**Hidden tag**:
A hashtag attached to a post without appearing in its text. A post can have up to eight.

**Hashtag group**:
A named set of hidden tags that can be added to a post at once. It is a device setting.
_Avoid_: Tag preset, tag list

**Interaction settings**:
Who can reply to a thread, and whether its posts can be quoted. Each account has its own defaults for new posts, which are an account preference.
_Avoid_: Reply gate, threadgate, postgate (except for the records themselves)

**Hidden reply**:
A reply that the thread's author has collapsed for everyone. Anyone can still open it.

**Detached quote**:
A quote post that the quoted author has removed their post from.

**Synced draft**:
A draft stored on Bluesky for one account, available in the other apps that account uses.
_Avoid_: Server draft, cloud draft

**Device draft**:
A draft kept only in this browser.
_Avoid_: Local draft

### Moderation

**Muted word**:
A word, phrase or tag that one account hides. It is an account preference, so it also applies in other Bluesky apps.
_Avoid_: Keyword filter, word filter

**Keyword filter**:
A named set of phrases that warns about or hides matching posts in every account's columns. It is a device setting.
_Avoid_: Muted word, word filter

**Labeler**:
An account that publishes labels on other people's posts and profiles. Each signed-in account chooses which labelers it subscribes to, and Bluesky's own labeler always applies.
_Avoid_: Label provider, moderation service

**Adult content switch**:
The account preference that allows adult content to be shown at all. While it is off, adult labels always hide content, whatever their visibility is set to.

**Silenced user**:
Someone whose posts are hidden in every account's columns until a set time. It is a device setting, separate from an account's mutes on Bluesky.
_Avoid_: Temporary mute

**Hidden reposter**:
Someone whose reposts, but not their own posts, are hidden in every account's timelines. It is a device setting.

**Scoped mute**:
A mute that hides only someone's reposts, only their quote posts, or both, for one account. Bluesky stores it, so it also applies in other Bluesky apps.
_Avoid_: Partial mute, hidden reposter
