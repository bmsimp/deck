"""Stop hook: remove Orca worktrees whose PRs have merged.

Nothing in a Claude session fires when a PR merges on GitHub, so at the end of
a turn this hook sweeps up whatever has already merged (the cleanup standard
from bmsimp/deck#34). At most once every 10 minutes, it lists the deck repo's
Orca worktrees and removes each one whose branch's PR on bmsimp/deck is
MERGED at exactly the worktree's local HEAD. Then it fast-forwards the main
checkout if it is on dev or trunk.

It keeps:
  - the main worktree and the caller's own worktree (the hook's cwd);
  - detached-HEAD worktrees, and worktrees on dev or trunk;
  - worktrees with a live terminal, a working agent, or an Orca worker
    dispatch that has not settled. One unused PowerShell terminal doesn't
    count: Orca can open one in every new worktree. Neither does a finished
    automation chat (see finished_chat), or an idle one whose PR merged at
    its HEAD, whatever its workspace status;
  - worktrees whose PR is open, closed unmerged, missing, or merged at a
    different commit than the local HEAD (work added after the merge). A
    finished automation chat with no PR and no commits of its own, such as
    triage, is removed;
  - worktrees with tracked changes, or untracked files other than install
    caches (node_modules/, .pnpm-store/, node-compile-cache/).

The hook never blocks the Stop. It always exits 0 without a `decision`. On any
gh, git or orca error it prints a note to stderr and stops sweeping.

Usage: python -I sweep-merged-worktrees.py             (reads the Stop JSON on stdin)
       python -I sweep-merged-worktrees.py --dry-run   (report only; no throttle, removes nothing)
       python -I sweep-merged-worktrees.py --now       (sweep right away; no throttle. Run after merging a PR)
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

REPO = "bmsimp/deck"
LONG_LIVED = ("dev", "trunk")
THROTTLE_SECONDS = 10 * 60
FINISHED_IDLE_SECONDS = 30 * 60
CACHE_DIRS = {"node_modules", ".pnpm-store", "node-compile-cache"}
# Dispatch states after which a worker is no longer running. Anything else
# (ready, running, waiting, an unknown new state) counts as running.
SETTLED_STATES = {"succeeded", "failed", "canceled", "cancelled", "abandoned", "stopped", "blocked"}
# `orca worktree ps` agent states that mean the agent is not doing anything.
IDLE_AGENT_STATES = {"done"}
MAX_WORKER_PAGES = 20


class ToolError(Exception):
    pass


def run(args, cwd=None, timeout=30):
    exe = shutil.which(args[0])
    if not exe:
        raise ToolError(f"{args[0]} not found")
    try:
        p = subprocess.run([exe] + args[1:], cwd=cwd, capture_output=True, text=True,
                           encoding="utf-8", errors="replace", timeout=timeout)
    except subprocess.TimeoutExpired:
        raise ToolError(f"{' '.join(args[:3])} timed out")
    except OSError as e:
        raise ToolError(f"{' '.join(args[:3])} could not run: {e}")
    if p.returncode != 0:
        raise ToolError(f"{' '.join(args[:3])} failed: {(p.stderr or p.stdout).strip()[:200]}")
    return p.stdout


def orca_json(args, timeout=30):
    """Run an orca command with --json and return its `result`."""
    out = json.loads(run(["orca"] + args + ["--json"], timeout=timeout))
    if not out.get("ok", False):
        raise ToolError(f"orca {' '.join(args[:2])} failed: {str(out.get('error'))[:200]}")
    return out.get("result") or {}


def norm(path):
    """Comparable form of a path: absolute, forward slashes, case-folded on Windows."""
    return os.path.normcase(os.path.abspath(path)).replace("\\", "/").rstrip("/")


def inside(path, root):
    path, root = norm(path), norm(root)
    return path == root or path.startswith(root + "/")


# --- throttle ---------------------------------------------------------------

def stamp_path(main):
    key = hashlib.sha1(norm(main).encode("utf-8")).hexdigest()[:12]
    return os.path.join(tempfile.gettempdir(), f"deck-sweep-merged-worktrees-{key}.stamp")


def throttled(main, now=None):
    """True if a sweep ran in the last THROTTLE_SECONDS. Otherwise claim this slot."""
    now = time.time() if now is None else now
    path = stamp_path(main)
    try:
        if now - os.path.getmtime(path) < THROTTLE_SECONDS:
            return True
    except OSError:
        pass
    try:
        with open(path, "w", encoding="utf-8") as f:
            f.write(str(now))
        os.utime(path, (now, now))
    except OSError:
        pass
    return False


# --- inputs -----------------------------------------------------------------

def main_checkout(cwd):
    common = run(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], cwd).strip()
    return os.path.dirname(common.rstrip("/\\"))


def short_branch(ref):
    ref = ref or ""
    return ref[len("refs/heads/"):] if ref.startswith("refs/heads/") else ref


def running_workspaces():
    """Normalized paths of workspaces with a worker dispatch that has not settled."""
    busy, cursor = set(), None
    for _ in range(MAX_WORKER_PAGES):
        args = ["orchestration", "worker-list", "--environment", "local", "--limit", "100"]
        if cursor:
            args += ["--cursor", cursor]
        result = orca_json(args)
        for w in result.get("workers") or []:
            state = (w.get("state") or "").lower()
            ws = w.get("workspace") or ""
            if state not in SETTLED_STATES and ws:
                busy.add(norm(ws.split("::", 1)[-1]))
        cursor = result.get("nextCursor")
        if not cursor:
            break
    return busy


def list_activity():
    return orca_json(["worktree", "ps", "--limit", "500"]).get("worktrees") or []


def agents_idle(w):
    return all((a.get("state") or "").lower() in IDLE_AGENT_STATES for a in w.get("agents") or [])


def finished_chat(w, now=None, any_status=False):
    """True if an Orca automation started this workspace and its agent is finished with it.

    The agent marked it completed, has no turn running or question open, and neither it nor
    its terminal has done anything for FINISHED_IDLE_SECONDS. Only the agent's own terminal
    may be open. A missing field means no.

    With any_status, the workspace status doesn't matter. An agent can leave it in review
    after Brian answers its question, so this is used only once its PR has merged.
    """
    agents = w.get("agents") or []
    if w.get("automationCreated") is not True or w.get("isPinned"):
        return False
    if not any_status and w.get("workspaceStatus") != "completed":
        return False
    if not agents or not agents_idle(w):
        return False
    if (w.get("liveTerminalCount") or 0) > len(agents) or w.get("unverifiableTerminalCount"):
        return False
    times = [w.get("lastOutputAt")] + [a.get(key) for a in agents for key in ("stateStartedAt", "updatedAt")]
    times = [t for t in times if t]
    now = time.time() if now is None else now
    return bool(times) and now - max(times) / 1000 >= FINISHED_IDLE_SECONDS


def still_finished(path, any_status=False):
    """Ask Orca again just before a removal, in case someone went back to the chat."""
    return any(norm(w["path"]) == norm(path) and finished_chat(w, any_status=any_status)
               for w in list_activity() if w.get("path"))


def activity():
    """Return ({normalized path: reason it is busy}, {normalized paths of finished automation chats},
    {normalized paths of idle automation chats not marked completed}).

    An idle chat is still busy unless its PR turns out to have merged at its HEAD.
    """
    busy, finished, idle = {}, set(), set()
    for w in list_activity():
        path = w.get("path")
        if not path:
            continue
        if not agents_idle(w):
            busy[norm(path)] = "agent working"
            continue
        if finished_chat(w):
            finished.add(norm(path))
            continue
        if finished_chat(w, any_status=True):
            idle.add(norm(path))
        if (w.get("liveTerminalCount") or 0) > 0 and not only_unused_terminal(path):
            busy[norm(path)] = "live terminal"
    return busy, finished, idle


def only_unused_terminal(path):
    """True if the worktree's one terminal shows nothing but a PowerShell prompt at its root.

    Any other output, a second terminal, or a failed lookup means it may be in use.
    """
    try:
        listed = orca_json(["terminal", "list", "--worktree", f"path:{path}"])
        terminals = listed.get("terminals") or []
        if len(terminals) != 1 or listed.get("truncated"):
            return False
        screen = orca_json(["terminal", "read", "--terminal", terminals[0]["handle"]]).get("terminal") or {}
        if screen.get("truncated") or screen.get("limited"):
            return False
        lines = [line.strip() for line in screen.get("tail") or [] if line.strip()]
        if len(lines) != 1 or not (lines[0].startswith("PS ") and lines[0].endswith(">")):
            return False
        return norm(lines[0][len("PS "):-1]) == norm(path)
    except (ToolError, ValueError, KeyError, TypeError, AttributeError):
        return False


def merged_pr(branch, head):
    """Return (PR number, None) if the branch's PR merged at `head`, else (None, reason)."""
    out = run(["gh", "pr", "list", "--repo", REPO, "--head", branch, "--state", "all",
               "--json", "number,state,headRefOid"])
    prs = json.loads(out)
    if not prs:
        return None, "no PR"
    open_prs = [p for p in prs if p.get("state") == "OPEN"]
    if open_prs:
        return None, f"PR #{open_prs[0]['number']} is open"
    merged = [p for p in prs if p.get("state") == "MERGED"]
    if not merged:
        return None, f"PR #{prs[0]['number']} is {str(prs[0].get('state')).lower()}"
    for p in merged:
        if p.get("headRefOid") == head:
            return p["number"], None
    return None, f"HEAD moved on after PR #{merged[0]['number']} merged"


def own_commits(path):
    """Count commits that are on neither long-lived branch. A stale ref only counts more."""
    return int(run(["git", "rev-list", "--count", "HEAD", "--not", *(f"origin/{b}" for b in LONG_LIVED)], path))


def branch_exists(main, branch):
    try:
        run(["git", "rev-parse", "--verify", "--quiet", f"refs/heads/{branch}"], main)
        return True
    except ToolError:
        return False


def dirt(path):
    """Return why the worktree is not clean, or None. Install caches are allowed."""
    out = run(["git", "status", "--porcelain", "--untracked-files=normal"], path)
    for line in out.splitlines():
        if not line.strip():
            continue
        if not line.startswith("??"):
            return "tracked changes"
        name = line[3:].strip().strip('"')
        if not CACHE_DIRS.intersection(name.replace("\\", "/").strip("/").split("/")):
            return f"untracked {name}"
    return None


# --- sweep ------------------------------------------------------------------

def sweep(cwd, dry_run=False, now=False):
    """Return (removed, kept, notes), or None when throttled. Raises ToolError on any tool failure.

    `kept` lists (name, reason, notable). A notable keep is a merged PR whose
    worktree could not be removed, which a human may want to look at.
    """
    main = main_checkout(cwd)
    if not (dry_run or now) and throttled(main):
        return None
    removed, skipped, notes = [], [], []
    worktrees = orca_json(["worktree", "list", "--repo", f"path:{main}"]).get("worktrees") or []
    busy, finished, idle = activity()
    running = running_workspaces()

    for w in worktrees:
        path = w.get("path")
        if not path:
            continue
        name = os.path.basename(path.rstrip("/\\"))
        if w.get("isMainWorktree") or norm(path) == norm(main):
            continue
        if inside(cwd, path):
            continue
        if w.get("isBare"):
            continue
        branch = short_branch(w.get("branch"))
        if not branch:
            skipped.append((name, "detached HEAD", False))
            continue
        if branch in LONG_LIVED:  # a release PR merges `dev` itself
            skipped.append((name, f"on {branch}", False))
            continue
        if norm(path) in running:
            skipped.append((name, "worker running", False))
            continue
        if norm(path) in busy and norm(path) not in idle:
            skipped.append((name, busy[norm(path)], False))
            continue
        if not os.path.isdir(path):
            skipped.append((name, "missing on disk", False))
            continue
        head = run(["git", "rev-parse", "HEAD"], path).strip()
        number, why = merged_pr(branch, head)
        label = f"PR #{number}"
        if norm(path) in idle and not number and norm(path) in busy:
            skipped.append((name, busy[norm(path)], False))
            continue
        if why == "no PR" and norm(path) in finished:
            commits = own_commits(path)
            label, why = "finished, no PR", f"no PR, {commits} commits of its own" if commits else None
        if why:
            skipped.append((name, why, why.startswith("HEAD moved on")))
            continue
        why = dirt(path)
        if why:
            skipped.append((name, f"PR #{number} merged, but {why}" if number else f"finished, but {why}", True))
            continue
        if dry_run:
            removed.append(f"{name} ({label}, dry run)")
            continue
        if (norm(path) in finished and not still_finished(path)) or \
                (norm(path) in idle and not still_finished(path, any_status=True)):
            skipped.append((name, "in use again", False))
            continue
        result = orca_json(["worktree", "rm", "--worktree", f"path:{path}", "--force", "--delete-branch"],
                           timeout=120)
        outcome = result.get("branchDeleteOutcome") or ("deleted" if result.get("branchDeleted") else None)
        if outcome != "deleted":
            # The PR merged at exactly this commit, or the branch has no commits
            # of its own, so it holds nothing that isn't on dev or trunk.
            try:
                if branch_exists(main, branch):
                    run(["git", "branch", "-D", branch], main)
            except ToolError as e:
                notes.append(f"kept branch {branch}: {e}")
        removed.append(f"{name} ({label})")

    if removed and not dry_run:
        notes.extend(fast_forward(main))
    return removed, skipped, notes


def fast_forward(main):
    branch = run(["git", "branch", "--show-current"], main).strip()
    if branch not in LONG_LIVED:
        return [f"main checkout is on {branch or 'a detached HEAD'}, not dev or trunk; did not pull"]
    if any(line and not line.startswith("??")
           for line in run(["git", "status", "--porcelain"], main).splitlines()):
        return [f"main checkout has tracked changes; did not pull {branch}"]
    run(["git", "pull", "--ff-only", "--quiet"], main, timeout=60)
    return [f"fast-forwarded {branch}"]


def summary(removed, kept, notes, notable_only=False):
    """One line naming what was removed and kept. With notable_only, leave out routine keeps."""
    parts = []
    if removed:
        parts.append("removed " + ", ".join(removed))
    shown = [f"{name} ({why})" for name, why, notable in kept if notable or not notable_only]
    if shown:
        parts.append("kept " + ", ".join(shown))
    parts.extend(notes)
    return "Worktree sweep: " + "; ".join(parts) + "." if parts else None


def handle(hook, dry_run=False):
    """Run one sweep. Return (full line for stderr, line for the user), either may be None."""
    cwd = hook.get("cwd") or os.getcwd()
    try:
        swept = sweep(cwd, dry_run)
    except (ToolError, ValueError, KeyError, TypeError, AttributeError) as e:
        print(f"sweep-merged-worktrees hook stopped (no harm done): {e}", file=sys.stderr)
        return None, None
    if swept is None:
        return None, None
    return summary(*swept), summary(*swept, notable_only=True)


def main(argv=()):
    if "--dry-run" in argv:
        # Report what a sweep would remove, ignoring the throttle; remove nothing.
        print(summary(*sweep(os.getcwd(), dry_run=True)) or "Worktree sweep: nothing to report.")
        return 0
    if "--now" in argv:
        # Run by hand after a merge, so report the result and any failure plainly.
        try:
            print(summary(*sweep(os.getcwd(), now=True)) or "Worktree sweep: nothing to report.")
        except (ToolError, ValueError, KeyError, TypeError, AttributeError) as e:
            print(f"Worktree sweep stopped: {e}", file=sys.stderr)
            return 1
        return 0
    try:
        hook = json.load(sys.stdin)
    except Exception as e:
        print(f"sweep-merged-worktrees hook skipped: unreadable input: {e}", file=sys.stderr)
        return 0
    full, brief = handle(hook if isinstance(hook, dict) else {})
    if full:
        print(full, file=sys.stderr)  # Claude Code shows exit-0 stderr only in the debug log
    if brief:
        print(json.dumps({"systemMessage": brief}))  # shown to the user; no `decision`, so the Stop goes ahead
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except Exception as e:  # never fail the Stop
        print(f"sweep-merged-worktrees hook crashed (no harm done): {e}", file=sys.stderr)
        sys.exit(0)
