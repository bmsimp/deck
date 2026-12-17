# Drafts sync with the account they're written for

Drafts used to be kept only in this browser. Saving one now stores it on Bluesky for the composer's account, so it shows up in the other apps that account uses, and drafts from those apps show up here. Replies, and the drafts that were already in the browser, stay on the device. Nothing is uploaded without being asked: an existing draft goes to Bluesky only when someone picks "Move to Bluesky" for it.

## Considered options

- **Upload the existing drafts automatically.** Rejected because they were written when drafts never left the browser, and they would appear in every other app without anyone having asked for it.
- **Sync replies as normal posts.** Rejected because a Bluesky draft has no field for the post it replies to. Opened in another app, it would be posted as a new thread.

## Consequences

- There are two kinds of drafts in one list, and the ones that aren't on Bluesky are marked "On this device".
- Bluesky doesn't store a draft's images and videos, only where they are on the device that saved it. Other devices can see that something is missing but can't post it.
- Hidden tags, the language of each post and the media of synced drafts are kept in a database of their own in this browser. The database of device drafts keeps its version, so a build from before this still opens it.
- A synced draft has no name, since Bluesky has nowhere to keep one.
