## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues on the fork `bmsimp/deck` (not upstream). See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Green-CI gate

A `PreToolUse` hook denies `worker_done --outcome succeeded` until your PR's `ci` check is green on your pushed `HEAD`. See `docs/agents/green-ci-gate.md`.
