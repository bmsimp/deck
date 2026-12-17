## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues on the fork `bmsimp/deck` (not upstream). See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Merging and releases

Branch from `dev` and target it with PRs. `trunk` is what's live and only takes releases. A worker may merge its own PR into `dev` if it meets every condition in `docs/agents/merge-policy.md`. Releases: `docs/agents/release.md`.

### Green-CI gate

A `PreToolUse` hook denies `worker_done --outcome succeeded` until your PR's `ci` check is green on your pushed `HEAD`. See `docs/agents/green-ci-gate.md`.

### Worktree sweep

A `Stop` hook removes Orca worktrees whose PRs have merged (at most every 10 minutes), deletes their local branches and fast-forwards the main checkout. It never removes your own worktree, a running worker's, or one with uncommitted work. After you merge a PR, run `python -I .claude/hooks/sweep-merged-worktrees.py --now` from the main checkout instead of waiting for the hook. See `docs/agents/sweep-merged-worktrees.md`.
