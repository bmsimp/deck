"""PreToolUse hook: no succeeded worker_done until the PR's ci check is green.

Acts only on a Bash or PowerShell command that runs `orchestration send` with
`--type worker_done` and an outcome of `succeeded` (or no outcome). If HEAD
has no commits beyond origin/trunk and origin/dev there is nothing to open a PR for, so the
call passes. Otherwise it looks up the PR for the current branch of the hook's cwd and denies the call
when there is no PR, when the `ci` check is missing, pending or failing, or
when the PR head is not the local HEAD (unpushed work).

Reports with outcome `blocked` or `failed` always pass. If gh or git is
missing, times out or errors, the call is allowed and only a note is printed:
a GitHub outage must not trap workers.

Usage: python -I require-green-ci.py   (reads the PreToolUse JSON on stdin)
"""
import json
import re
import shutil
import subprocess
import sys

REPO = "bmsimp/deck"
CHECK_NAME = "ci"
# Commits already on either long-lived branch are not the worker's own.
BASES = ["origin/trunk", "origin/dev"]
GATED_OUTCOMES = {"succeeded"}

SEND_RE = re.compile(r"\borca(?:\.exe|\.cmd)?[\"']?\s+orchestration\s+send\b", re.IGNORECASE)
TYPE_RE = re.compile(r"""--type(?:\s+|=)["']?worker_done\b""")
OUTCOME_RE = re.compile(r"""--outcome(?:\s+|=)["']?([A-Za-z_-]+)""")

WHAT_TO_DO = (
    "Fix the cause and push, then wait for `gh pr checks <n> --repo " + REPO + " --watch` to go green "
    "before sending worker_done. If the failure is outside your task's scope, `ask` the coordinator "
    "and send worker_done with `--outcome blocked` instead."
)


class ToolError(Exception):
    pass


def run(args, cwd):
    exe = shutil.which(args[0])
    if not exe:
        raise ToolError(f"{args[0]} not found")
    try:
        p = subprocess.run([exe] + args[1:], cwd=cwd, capture_output=True, text=True,
                           encoding="utf-8", errors="replace", timeout=30)
    except subprocess.TimeoutExpired:
        raise ToolError(f"{' '.join(args[:3])} timed out")
    except OSError as e:
        raise ToolError(f"{' '.join(args[:3])} could not run: {e}")
    if p.returncode != 0:
        raise ToolError(f"{' '.join(args[:3])} failed: {p.stderr.strip()[:200]}")
    return p.stdout


def gated(command):
    """True when the command sends a worker_done whose outcome is succeeded or absent."""
    if not SEND_RE.search(command) or not TYPE_RE.search(command):
        return False
    m = OUTCOME_RE.search(command)
    return m is None or m.group(1).lower() in GATED_OUTCOMES


def ci_state(rollup):
    """Return 'green', 'missing', 'pending' or 'failing' for the ci check in a statusCheckRollup."""
    runs = [c for c in rollup or [] if (c.get("name") or c.get("context")) == CHECK_NAME]
    if not runs:
        return "missing"
    states = []
    for c in runs:
        if c.get("__typename") == "StatusContext" or "state" in c:
            s = (c.get("state") or "").upper()
            states.append("green" if s == "SUCCESS" else "pending" if s in ("PENDING", "EXPECTED") else "failing")
        elif (c.get("status") or "").upper() != "COMPLETED":
            states.append("pending")
        else:
            states.append("green" if (c.get("conclusion") or "").upper() == "SUCCESS" else "failing")
    for worst in ("failing", "pending"):
        if worst in states:
            return worst
    return "green"


def problem(cwd):
    """Return a deny reason, or None when the PR's ci check is green on the local HEAD."""
    # No commits of its own (research, triage, a checkout on dev or trunk): nothing to open a PR for.
    ahead = int(run(["git", "rev-list", "--count", "HEAD", "--not", *BASES], cwd).strip())
    if ahead == 0:
        return None
    branch = run(["git", "branch", "--show-current"], cwd).strip()
    if not branch:
        return ("Your worktree is on a detached HEAD, so it has no PR. Check out your task branch, push it "
                f"and open a PR with `gh pr create --repo {REPO} --base dev`.")
    try:
        # gh needs the branch spelled out when --repo is given.
        out = run(["gh", "pr", "view", branch, "--repo", REPO,
                   "--json", "number,url,headRefOid,statusCheckRollup"], cwd)
    except ToolError as e:
        if "no pull requests found" in str(e).lower():
            return (f"There is no PR on {REPO} for branch {branch}. Push the branch and open one with "
                    f"`gh pr create --repo {REPO} --base dev`, then wait for its ci check to go green.")
        raise
    pr = json.loads(out)
    head = run(["git", "rev-parse", "HEAD"], cwd).strip()
    where = f"PR #{pr['number']} ({pr['url']})"
    if pr.get("headRefOid") != head:
        return (f"{where} is at {str(pr.get('headRefOid'))[:9]}, but your local HEAD is {head[:9]}. "
                "Push your work (or pull the remote commits), then wait for the ci check on the new head.")
    state = ci_state(pr.get("statusCheckRollup"))
    if state == "green":
        return None
    detail = {
        "missing": f"has no `{CHECK_NAME}` check yet",
        "pending": f"has its `{CHECK_NAME}` check still running",
        "failing": f"has a failing `{CHECK_NAME}` check",
    }[state]
    return f"{where} {detail}."


def deny(reason):
    return {
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": f"worker_done blocked: {reason} {WHAT_TO_DO}",
        }
    }


def decide(hook):
    """Return the JSON to print, or None to let the call through untouched."""
    command = (hook.get("tool_input") or {}).get("command") or ""
    if not isinstance(command, str) or not gated(command):
        return None
    try:
        reason = problem(hook.get("cwd") or None)
    except (ToolError, ValueError, KeyError, TypeError) as e:
        print(f"require-green-ci hook skipped (fail open): {e}", file=sys.stderr)
        return None
    return deny(reason) if reason else None


def main():
    try:
        hook = json.load(sys.stdin)
    except Exception as e:
        print(f"require-green-ci hook skipped: unreadable input: {e}", file=sys.stderr)
        return 0
    out = decide(hook if isinstance(hook, dict) else {})
    if out:
        print(json.dumps(out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
