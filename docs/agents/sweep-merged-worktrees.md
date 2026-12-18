# Sweep merged worktrees at the end of a turn

When a PR merges, its Orca worktree and local branch should go, and the main checkout should be fast-forwarded (the standard agreed on #34). GitHub deletes the remote branch itself (`delete_branch_on_merge`). Nothing in a Claude session fires when a PR merges on GitHub, so a Claude Code hook sweeps up whatever has already merged each time a session finishes a turn.

## What it does

`.claude/settings.json` registers a `Stop` hook, which runs `.claude/hooks/sweep-merged-worktrees.py`. Every deck session (the coordinator, workers and Brian) runs it at the end of each turn. The hook:

1. **Throttles.** It sweeps at most once every 10 minutes per main checkout. The stamp file is `deck-sweep-merged-worktrees-<hash>.stamp` in the OS temp dir. Delete it to force the next Stop to sweep.
2. Finds the main checkout from `git rev-parse --git-common-dir` and lists its worktrees with `orca worktree list --repo path:<main> --json`.
3. Reads what is running from `orca orchestration worker-list --environment local --json` (every page) and `orca worktree ps --json`.
4. For each worktree, **keeps** it if it is:
   - the main worktree, or the worktree the session is in (the hook's `cwd`);
   - on a detached HEAD, or on `dev` or `trunk`;
   - the workspace of a worker dispatch that hasn't settled. Settled means `succeeded`, `failed`, `canceled`, `abandoned`, `stopped` or `blocked`; any other state counts as running. A finished worker keeps its terminal open (`terminalState: retained`), so terminal accounting alone isn't used;
   - showing a live terminal (`liveTerminalCount > 0`) or an agent that isn't `done` in `orca worktree ps`. One unused terminal doesn't count, because Orca can open one in every new worktree. Unused means it's the worktree's only terminal and its screen (`orca terminal read`) shows nothing but a PowerShell prompt at the worktree's root. If it has any other output, or can't be read, the worktree is kept. A finished automation chat's terminal doesn't count either (see below);
   - on a branch with no PR on `bmsimp/deck` (unless it's a finished automation chat with no commits of its own), an open PR, or a PR closed unmerged (`gh pr list --head <branch> --state all`);
   - on a branch whose PR merged at a different commit than the local `HEAD`, so work was added after the merge;
   - dirty: `git status --porcelain` shows tracked changes, or untracked files other than install caches (`node_modules/`, `.pnpm-store/`, `node-compile-cache/`).
5. **Removes** what's left with `orca worktree rm --worktree path:<path> --force --delete-branch --json`. `--force` is there only to discard those caches and stop the retained worker terminals. If Orca keeps the local branch because it can't prove it merged, the hook deletes it with `git branch -D`. That's safe: the PR merged at exactly that commit, or the branch had no commits of its own.
6. If it removed anything, and the main checkout is on `dev` or `trunk` with no tracked changes, it runs `git pull --ff-only` there.

## Finished automation chats

Orca leaves an automation's chat open when its agent finishes. The sweep closes it, along with its worktree, when all of these hold in `orca worktree ps`:

- an automation started it (`automationCreated`), it's marked `completed`, and it isn't pinned. If its PR merged at the local `HEAD`, any status will do: a builder that asked Brian about a merge can be left `in-review` after he says yes;
- every agent in it is `done`, so no turn is running and no question is open;
- nothing has happened in it for 30 minutes (the latest of the terminal's last output and the agent's last activity);
- no terminal is open besides the agent's own.

The other rules still apply: its PR merged at the local `HEAD`, or it has no PR and no commits beyond `origin/dev` and `origin/trunk` (triage chats, for example), and nothing is uncommitted. The hook asks Orca again just before it removes one. `--now` waits for the 30 minutes too.

To keep a chat, pin its workspace, or move it out of `completed` if its PR hasn't merged.

## After you merge a PR

Sweep right away, from the main checkout:

```sh
python -I .claude/hooks/sweep-merged-worktrees.py --now
```

The Stop hook alone can miss the last merge of a session: if a sweep ran less than 10 minutes earlier, the Stop after the merge is throttled, and the worktree stays until another session finishes a turn. `--now` ignores the throttle and doesn't use up its slot. It keeps everything the hook would keep, prints the full line (including routine keeps), and exits 1 with the error if `gh`, `git` or `orca` fails.

It fast-forwards the main checkout only when it removed a worktree. Otherwise, run `git pull --ff-only` yourself.

## What you see

The hook never blocks the Stop. It always exits 0 and never prints a `decision`.

- If the sweep removed a worktree, or kept one whose PR merged (dirty, or `HEAD` moved on), the hook prints `{"systemMessage": "Worktree sweep: ..."}`, which Claude Code shows to the user. For example: `Worktree sweep: removed gallery-embed (PR #30); fast-forwarded trunk.`
- The full line, including routine keeps such as open PRs and running workers, goes to stderr. Claude Code shows exit-0 stderr only in the debug log (`claude --debug`).
- If `gh`, `git` or `orca` is missing, times out or errors, the hook prints a note to stderr and stops sweeping. Worktrees it already removed stay removed. The next sweep picks up the rest.

To see what a sweep would do without removing anything or touching the throttle, run it from inside the repo:

```sh
python -I .claude/hooks/sweep-merged-worktrees.py --dry-run
```

## Limits

- A finished chat's last message goes with it. What Brian needs later has to be on the issue or PR.
- Only a PowerShell prompt counts as unused. A Git Bash, WSL or customised prompt still keeps the worktree.
- A session that moved into the worktree from another checkout may not show up in `orca worktree ps`. Another session's sweep can then remove the worktree after its PR merges. Uncommitted work still keeps it.
- `worker-list` is scoped to the Run bound to the calling terminal, if there is one. Workers from other Runs are then invisible to it, but their agents still show as working in `orca worktree ps`, which the hook also checks.
- A Stop takes a few seconds more when the throttle lets a sweep through (about 3 seconds with five worktrees, plus about 1 second per PR lookup). The hook's `timeout` is 180 seconds.

## Tests

Standard library only, no network (`gh`, `git` and `orca` are mocked):

```sh
python -I -m unittest discover -s .claude/hooks -p "test_*.py"
```

## Changing it

The hook is agent config. A human merges changes to it.
