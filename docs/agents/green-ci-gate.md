# Green-CI gate for worker_done

A worker may not report a task as done while its PR's `ci` check is red, still running or missing. A rule in the worker's brief isn't enough, because the worker decides whether the rule applies. So a Claude Code hook enforces it instead.

## What it does

`.claude/settings.json` registers a `PreToolUse` hook on `Bash|PowerShell`, which runs `.claude/hooks/require-green-ci.py`. The hook only acts on a command that runs `orca orchestration send` with `--type worker_done` and `--outcome succeeded`, or with no outcome. For that command it:

1. reads the branch checked out in the session's current directory (the hook's `cwd`);
2. looks up that branch's PR on `bmsimp/deck` with `gh pr view <branch> --repo bmsimp/deck`;
3. **denies** the call if there is no PR, if the PR's head commit isn't the local `HEAD` (unpushed work), or if the `ci` check is missing, pending or failing.

The deny reason tells the worker what to do: fix the problem, push, and wait for `gh pr checks <n> --repo bmsimp/deck --watch` to go green. If the failure is outside its task's scope, the worker should `ask` the coordinator and send `worker_done --outcome blocked`.

## What it lets through

- Any other command, including `ask`, `escalation` and `check`.
- `worker_done` with `--outcome blocked` or `--outcome failed`. Those always pass.
- Everything, if `git` or `gh` is missing, times out or errors. The hook prints a note to stderr and allows the call. A GitHub outage must not trap workers. Claude Code's `onFailure: "continue"` does the same if the script itself crashes.

The hook matches on the command text. A command that only mentions such a send, such as an `echo` of the whole `orca ...` line or a heredoc containing it, is gated too. Write test input with a file tool rather than on the command line.

## Tests

Standard library only, no network (`gh` and `git` are mocked):

```sh
python -I -m unittest discover -s .claude/hooks -p "test_*.py"
```

## Changing it

The hook is agent/CI config. A human merges changes to it.
