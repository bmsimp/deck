# Moderation follows each account's Bluesky preferences

Moderation used to be one set of device settings applied to every signed-in account. Labelers, label visibility, the adult content switch, muted words and hidden verification badges now come from each account's preferences on Bluesky and sync both ways, so a column shows what that account would see in the official app. Keyword filters, silenced users and hidden reposters stay device settings shared by every account.

## Considered options

- **One chosen account's preferences for every column.** Far less work and closest to the old behaviour, but other accounts' columns would ignore the moderation set up for them on Bluesky.
- **Combine every account's preferences, strictest wins.** Rejected because an edit or removal has no clear account to be saved to.
- **Convert keyword filters to muted words.** Rejected because muted words have no name, no "warn" action and no partial-word matching, and converting would write one shared list into every account.

## Consequences

- Muted words and keyword filters coexist on purpose: a muted word belongs to one account and follows it to other apps, and a keyword filter covers every column here.
- Anything that moderates content needs to know which account loaded it.
- Nothing from the old shared settings is uploaded. On first sync Bluesky's values win.
