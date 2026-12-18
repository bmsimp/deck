# Merge policy

Two long-lived branches:

- **`dev`**: where work lands. Branch from it and target it with PRs. It is the repo's default branch.
- **`trunk`**: what is live. Every push to it deploys to `deck.rhinoautomator.com`. It only takes releases and hotfixes. See `docs/agents/release.md`.

## A worker may merge its own PR into `dev`

All of these must hold:

1. The required `ci` check is green on the PR's current head.
2. The Cloudflare preview build (`Workers Builds: deck`) has finished with `success` on that same commit.
3. The PR adds or changes a test that fails before the change and passes after. The Evidence section shows both.
4. `mattpocock-skills:code-review` has been run on the final diff, with no blocking findings left.
5. The PR's Merge Danger section says **two-way door**, with a narrow blast radius.
6. Nothing in the list below applies.

Wait for the preview build on every PR you merge, including one Brian asked you to merge. Branch protection doesn't require it, so GitHub lets you merge early. Merging deletes the PR's branch, and a build still running then can stop partway and show as failed. Check it with:

```sh
gh api "repos/bmsimp/deck/commits/<sha>/check-runs" --jq '.check_runs[] | select(.name=="Workers Builds: deck") | [.status, .conclusion, .details_url] | @tsv'
```

No output means it hasn't started yet. If it fails, or hasn't finished after 15 minutes, leave the PR open and tell Brian, with the build link.

Merge exactly the commit you checked, then clean up:

```sh
gh pr merge <n> --repo bmsimp/deck --merge --match-head-commit <sha>
```

Say in `worker_done` that you merged, and how each condition was met. The coordinator runs the worktree sweep. If you're unsure whether a condition holds, it doesn't: leave the PR open and say why.

## Brian decides

Leave the PR open for Brian if it touches any of these:

- sign-in: auth, OAuth, scopes, sessions
- dependencies: adding or upgrading them, or `patches/`
- what's stored in localStorage or IndexedDB, including settings schemas and migrations
- deploy and CI config: `.github/`, `wrangler.jsonc`, build scripts
- agent config: `.claude/`, `CLAUDE.md`, `docs/agents/`
- **anything into `trunk`**, whatever it contains

An agent may merge one of these only when Brian asks for that specific PR to be merged.

Branch protection requires `ci` on both branches. `trunk` also requires `trunk-source`, which fails any PR whose source branch isn't `dev` or `hotfix/*`. It can't tell an agent from Brian, because both use the same GitHub account, so the rest of this policy rests on agents following it.
