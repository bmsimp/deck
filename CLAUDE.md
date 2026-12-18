## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues on the fork `bmsimp/deck` (not upstream). See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Merging and releases

Branch from `dev` and target it with PRs. `trunk` is what's live and only takes releases. A worker may merge its own PR into `dev` if it meets every condition in `docs/agents/merge-policy.md`. Releases: `docs/agents/release.md`.

### Watch the build after a merge

Whoever merges a PR, into `dev` or `trunk`, watches the Cloudflare build for the merge commit until it finishes. Brian doesn't get emails about these builds, so a failure nobody reports goes unnoticed. A merge to `dev` builds the `dev` preview; a merge to `trunk` deploys the live site.

```sh
sha=$(gh pr view <n> --repo bmsimp/deck --json mergeCommit --jq .mergeCommit.oid)
gh api "repos/bmsimp/deck/commits/$sha/check-runs" --jq '.check_runs[] | select(.name=="Workers Builds: deck") | [.status, .conclusion, .details_url] | @tsv'
```

- Only `completed` with `success` is a pass. No output means the build hasn't registered yet, so check again.
- If it ends any other way, or hasn't finished after 15 minutes, tell Brian right away: the PR, which branch, the result and the build link. A worker also tells its coordinator. Don't report the merge as done without saying so.
- If `trunk` failed, say that the release isn't live. Rolling back is Brian's call (`docs/agents/release.md`).

### Green-CI gate

A `PreToolUse` hook denies `worker_done --outcome succeeded` until your PR's `ci` check is green on your pushed `HEAD`. See `docs/agents/green-ci-gate.md`.

### Worktree sweep

A `Stop` hook removes Orca worktrees whose PRs have merged (at most every 10 minutes), deletes their local branches and fast-forwards the main checkout. It also closes automation chats that have been finished and idle for 30 minutes. It never removes your own worktree, a running worker's, or one with uncommitted work. After you merge a PR, run `python -I .claude/hooks/sweep-merged-worktrees.py --now` from the main checkout instead of waiting for the hook. See `docs/agents/sweep-merged-worktrees.md`.

### Waiting on Brian

When you need something from Brian, ask with `AskUserQuestion`; Orca shows a chat as needing Brian only while a question is open. A `Stop` hook blocks a turn that ends with "WAITING ON YOU:" in text. See `docs/agents/waiting-needs-question.md`.
