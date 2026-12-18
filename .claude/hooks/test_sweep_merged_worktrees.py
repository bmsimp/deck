"""Tests for sweep-merged-worktrees.py. No network: gh, git and orca are mocked.

Run from the repo root:
  python -I -m unittest discover -s .claude/hooks -p "test_*.py"
"""
import importlib.util
import io
import json
import os
import pathlib
import shutil
import tempfile
import time
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest import mock

_spec = importlib.util.spec_from_file_location(
    "sweep_merged_worktrees", pathlib.Path(__file__).with_name("sweep-merged-worktrees.py"))
hook = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(hook)

ROOT = pathlib.Path(tempfile.gettempdir()) / "sweep-hook-tests"
MAIN = str(ROOT / "deck")
HEAD = "a" * 40


def wt_path(name):
    return str(ROOT / "wt" / name)


class World:
    """A fake deck repo: Orca worktrees, PRs, git state and worker dispatches."""

    def __init__(self):
        self.worktrees = [{"path": MAIN, "branch": "refs/heads/trunk", "isMainWorktree": True}]
        self.heads = {}
        self.status = {}
        self.prs = {}
        self.workers = []
        self.ps = []
        self.screens = {}  # normalized path -> one list of screen lines per terminal
        self.read_extra = {}
        self.own_commits = "0"
        self.on_ps = None  # called after each `worktree ps`, to change the world mid-sweep
        self.main_branch = "trunk"
        self.main_status = ""
        self.fail = None
        self.calls = []
        self.removed = []

    def add(self, name, branch=None, pr_state="MERGED", pr_head=HEAD, head=HEAD, status=""):
        path = wt_path(name)
        os.makedirs(path, exist_ok=True)
        branch = branch if branch is not None else f"chore/{name}"
        self.worktrees.append({"path": path, "branch": f"refs/heads/{branch}" if branch else "",
                               "isMainWorktree": False})
        self.heads[hook.norm(path)] = head
        self.status[hook.norm(path)] = status
        if pr_state:
            self.prs[branch] = [{"number": 30, "state": pr_state, "headRefOid": pr_head}]
        return path

    def orca(self, args):
        if args[:2] == ["worktree", "list"]:
            return {"worktrees": self.worktrees}
        if args[:2] == ["worktree", "ps"]:
            answer = {"worktrees": json.loads(json.dumps(self.ps))}
            if self.on_ps:
                self.on_ps()
            return answer
        if args[:2] == ["terminal", "list"]:
            path = hook.norm(args[3][len("path:"):])
            return {"terminals": [{"handle": f"{path}#{i}"} for i in range(len(self.screens.get(path, [])))]}
        if args[:2] == ["terminal", "read"]:
            path, i = args[3].rsplit("#", 1)
            return {"terminal": {"tail": self.screens[path][int(i)], "truncated": False, "limited": False,
                                 **self.read_extra}}
        if args[:2] == ["orchestration", "worker-list"]:
            return {"workers": self.workers}
        if args[:2] == ["worktree", "rm"]:
            path = args[3][len("path:"):]
            self.removed.append(path)
            self.worktrees = [w for w in self.worktrees if w["path"] != path]
            return {"removing": True, "branchDeleted": True, "branchDeleteOutcome": "deleted"}
        raise AssertionError(f"unexpected orca call {args}")

    def run(self, args, cwd=None, timeout=30):
        self.calls.append(args)
        if self.fail and args[0] == self.fail:
            raise hook.ToolError(f"{args[0]} exploded")
        if args[0] == "orca":
            assert args[-1] == "--json", args
            return json.dumps({"ok": True, "result": self.orca(args[1:-1])})
        if args[0] == "gh":
            assert args[:4] == ["gh", "pr", "list", "--repo"] and args[4] == "bmsimp/deck", args
            branch = args[args.index("--head") + 1]
            return json.dumps(self.prs.get(branch, []))
        if args[:2] == ["git", "rev-parse"] and "--git-common-dir" in args:
            return MAIN + "/.git\n"
        if args[:3] == ["git", "rev-parse", "HEAD"]:
            return self.heads[hook.norm(cwd)] + "\n"
        if args[:2] == ["git", "rev-list"]:
            assert args[2:] == ["--count", "HEAD", "--not", "origin/dev", "origin/trunk"], args
            return self.own_commits + "\n"
        if args[:2] == ["git", "status"]:
            return self.main_status if hook.norm(cwd) == hook.norm(MAIN) else self.status[hook.norm(cwd)]
        if args[:3] == ["git", "branch", "--show-current"]:
            return self.main_branch + "\n"
        if args[:2] == ["git", "pull"]:
            return ""
        raise AssertionError(f"unexpected call {args}")


class SweepTest(unittest.TestCase):
    def setUp(self):
        self.world = World()
        stamp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(stamp_dir.cleanup)
        self.stamp = os.path.join(stamp_dir.name, "stamp")
        self.addCleanup(mock.patch.stopall)
        self.addCleanup(shutil.rmtree, ROOT, True)
        mock.patch.object(hook, "stamp_path", lambda main: self.stamp).start()
        mock.patch.object(hook, "run", self.world.run).start()

    def sweep(self, cwd=None):
        """Run the hook end to end. Return (stdout JSON or None, stderr text)."""
        stdin = io.StringIO(json.dumps({"hook_event_name": "Stop", "cwd": cwd or MAIN}))
        out, err = io.StringIO(), io.StringIO()
        with mock.patch("sys.stdin", stdin), redirect_stdout(out), redirect_stderr(err):
            code = hook.main([])
        self.assertEqual(code, 0)
        text = out.getvalue().strip()
        result = json.loads(text) if text else None
        if result:
            self.assertNotIn("decision", result)
        return result, err.getvalue()

    def pulled(self):
        return any(c[:2] == ["git", "pull"] for c in self.world.calls)

    def test_merged_pr_with_matching_head_is_removed(self):
        path = self.world.add("gallery-embed")
        out, err = self.sweep()
        self.assertEqual(self.world.removed, [path])
        self.assertIn("removed gallery-embed (PR #30)", out["systemMessage"])
        self.assertIn("fast-forwarded trunk", out["systemMessage"])
        self.assertTrue(self.pulled())
        rm = next(c for c in self.world.calls if c[:3] == ["orca", "worktree", "rm"])
        self.assertIn("--force", rm)
        self.assertIn("--delete-branch", rm)

    def test_open_pr_is_kept(self):
        self.world.add("atcute", pr_state="OPEN")
        out, err = self.sweep()
        self.assertEqual(self.world.removed, [])
        self.assertIsNone(out)  # a routine keep is not shown to the user
        self.assertIn("kept atcute (PR #30 is open)", err)
        self.assertFalse(self.pulled())

    def test_no_pr_is_kept(self):
        self.world.add("scratch", pr_state=None)
        self.sweep()
        self.assertEqual(self.world.removed, [])

    def test_merged_pr_whose_head_moved_on_is_kept(self):
        self.world.add("moved", pr_head="b" * 40)
        out, err = self.sweep()
        self.assertEqual(self.world.removed, [])
        self.assertIn("HEAD moved on after PR #30 merged", out["systemMessage"])

    def test_tracked_changes_are_kept(self):
        self.world.add("dirty", status=" M app/index.ts\n")
        out, err = self.sweep()
        self.assertEqual(self.world.removed, [])
        self.assertIn("merged, but tracked changes", out["systemMessage"])

    def test_unknown_untracked_files_are_kept(self):
        self.world.add("notes", status="?? node_modules/\n?? notes.md\n")
        out, err = self.sweep()
        self.assertEqual(self.world.removed, [])
        self.assertIn("untracked notes.md", out["systemMessage"])

    def test_install_caches_only_are_removed(self):
        path = self.world.add("cached", status="?? node-compile-cache/\n?? .pnpm-store/\n?? app/node_modules/\n")
        self.sweep()
        self.assertEqual(self.world.removed, [path])

    def test_live_terminal_is_kept(self):
        path = self.world.add("busy")
        self.world.ps = [{"path": path, "liveTerminalCount": 1, "agents": []}]
        out, err = self.sweep()
        self.assertEqual(self.world.removed, [])
        self.assertIn("busy (live terminal)", err)

    def add_with_terminals(self, name, *screens, agents=()):
        path = self.world.add(name)
        self.world.ps.append({"path": path, "liveTerminalCount": len(screens), "agents": list(agents)})
        self.world.screens[hook.norm(path)] = list(screens)
        return path

    def test_unused_terminal_is_removed(self):
        path = self.add_with_terminals("unused", [f"PS {wt_path('unused')}>"])
        out, _ = self.sweep()
        self.assertEqual(self.world.removed, [path])
        self.assertIn("removed unused (PR #30)", out["systemMessage"])

    def test_used_terminals_are_kept(self):
        prompt = f"PS {wt_path('busy')}>"
        for label, screens in {
            "command running": [[f"{prompt} pnpm dev"]],
            "earlier output": [[f"{prompt} git status", "nothing to commit", prompt]],
            "text typed at the prompt": [[f"{prompt} echo a > b>"]],
            "another directory": [[f"PS {MAIN}>"]],
            "not a prompt": [["Building..."]],
            "blank screen": [[]],
            "two unused terminals": [[prompt], [prompt]],
        }.items():
            with self.subTest(label):
                if os.path.exists(self.stamp):
                    os.remove(self.stamp)
                self.world.worktrees, self.world.ps = self.world.worktrees[:1], []
                self.add_with_terminals("busy", *screens)
                _, err = self.sweep()
                self.assertEqual(self.world.removed, [])
                self.assertIn("busy (live terminal)", err)

    def test_partly_read_terminal_is_kept(self):
        self.add_with_terminals("busy", [f"PS {wt_path('busy')}>"])
        self.world.read_extra = {"truncated": True}
        self.sweep()
        self.assertEqual(self.world.removed, [])

    def test_unused_terminal_with_working_agent_is_kept(self):
        self.add_with_terminals("busy", [f"PS {wt_path('busy')}>"], agents=[{"state": "working"}])
        _, err = self.sweep()
        self.assertEqual(self.world.removed, [])
        self.assertIn("busy (agent working)", err)

    def test_unreadable_terminal_is_kept_and_the_sweep_goes_on(self):
        self.add_with_terminals("busy", [f"PS {wt_path('busy')}>"])
        other = self.world.add("other")
        orca = self.world.orca

        def flaky(args):
            if args[:2] == ["terminal", "read"]:
                raise hook.ToolError("terminal gone")
            return orca(args)
        self.world.orca = flaky
        self.sweep()
        self.assertEqual(self.world.removed, [other])

    def add_chat(self, name="chat", pr_state="MERGED", idle_minutes=31, status="", agent=None, **fields):
        """An automation's worktree whose agent finished `idle_minutes` ago, with its terminal still open."""
        path = self.world.add(name, pr_state=pr_state, status=status)
        then = int((time.time() - idle_minutes * 60) * 1000)
        self.world.ps.append({
            "path": path, "automationCreated": True, "workspaceStatus": "completed", "isPinned": False,
            "liveTerminalCount": 1, "unverifiableTerminalCount": 0, "lastOutputAt": then,
            "agents": [{"state": "done", "stateStartedAt": then, "updatedAt": then, **(agent or {})}], **fields})
        self.world.screens[hook.norm(path)] = [["DONE: merged into dev"]]
        return path

    def test_finished_chat_is_removed(self):
        for pr_state, label in (("MERGED", "PR #30"), (None, "finished, no PR")):
            with self.subTest(label):
                if os.path.exists(self.stamp):
                    os.remove(self.stamp)
                path = self.add_chat(label.split()[0], pr_state=pr_state)
                out, _ = self.sweep()
                self.assertIn(path, self.world.removed)
                self.assertIn(f"({label})", out["systemMessage"])

    def test_unfinished_chat_is_kept(self):
        recent = int(time.time() * 1000)
        for label, kwargs in {
            "idle under 30 minutes": {"idle_minutes": 29},
            "recent terminal output": {"lastOutputAt": recent},
            "recent agent activity": {"agent": {"updatedAt": recent}},
            "question open": {"agent": {"state": "waiting"}},
            "agent working": {"agent": {"state": "working"}},
            "waiting on Brian, no PR": {"workspaceStatus": "in-review", "pr_state": None},
            "waiting on Brian, open PR": {"workspaceStatus": "in-review", "pr_state": "OPEN"},
            "waiting on Brian, merged PR, idle under 30 minutes": {"workspaceStatus": "in-review",
                                                                   "idle_minutes": 29},
            "not from an automation": {"automationCreated": None},
            "pinned": {"isPinned": True},
            "second terminal": {"liveTerminalCount": 2},
            "terminal Orca can't check": {"unverifiableTerminalCount": 1},
            "no times known": {"lastOutputAt": None, "agent": {"stateStartedAt": None, "updatedAt": None}},
            "open PR": {"pr_state": "OPEN"},
            "closed PR": {"pr_state": "CLOSED"},
            "changed files": {"status": " M app/index.ts\n"},
            "changed files and no PR": {"status": "?? notes.md\n", "pr_state": None},
        }.items():
            with self.subTest(label):
                if os.path.exists(self.stamp):
                    os.remove(self.stamp)
                self.world.worktrees, self.world.ps, self.world.prs = self.world.worktrees[:1], [], {}
                self.add_chat(**kwargs)
                self.sweep()
                self.assertEqual(self.world.removed, [])

    def test_idle_chat_whose_pr_merged_is_removed_whatever_its_status(self):
        # A builder that asked Brian about a merge leaves its workspace in review.
        path = self.add_chat(workspaceStatus="in-review")
        out, _ = self.sweep()
        self.assertEqual(self.world.removed, [path])
        self.assertIn("(PR #30)", out["systemMessage"])

    def test_idle_chat_whose_pr_merged_picked_up_again_is_kept(self):
        self.add_chat(workspaceStatus="in-review")
        self.world.on_ps = lambda: self.world.ps[0]["agents"][0].update(state="working")
        _, err = self.sweep()
        self.assertEqual(self.world.removed, [])
        self.assertIn("chat (in use again)", err)

    def test_finished_chat_with_commits_but_no_pr_is_kept(self):
        self.add_chat(pr_state=None)
        self.world.own_commits = "2"
        _, err = self.sweep()
        self.assertEqual(self.world.removed, [])
        self.assertIn("chat (no PR, 2 commits of its own)", err)

    def test_chat_picked_up_again_during_the_sweep_is_kept(self):
        self.add_chat()
        self.world.on_ps = lambda: self.world.ps[0]["agents"][0].update(state="working")
        _, err = self.sweep()
        self.assertEqual(self.world.removed, [])
        self.assertIn("chat (in use again)", err)

    def test_working_agent_is_kept(self):
        path = self.world.add("busy")
        self.world.ps = [{"path": path, "liveTerminalCount": 0, "agents": [{"state": "working"}]}]
        self.sweep()
        self.assertEqual(self.world.removed, [])

    def test_running_worker_is_kept(self):
        path = self.world.add("busy")
        self.world.workers = [{"state": "ready", "liveness": "live", "workspace": f"repo-id::{path}"}]
        out, err = self.sweep()
        self.assertEqual(self.world.removed, [])
        self.assertIn("busy (worker running)", err)

    def test_settled_worker_with_retained_terminal_is_removed(self):
        path = self.world.add("done")
        self.world.workers = [{"state": "succeeded", "liveness": "live", "terminalState": "retained",
                               "workspace": f"repo-id::{path}"}]
        self.world.ps = [{"path": path, "liveTerminalCount": 0, "agents": [{"state": "done"}]}]
        self.sweep()
        self.assertEqual(self.world.removed, [path])

    def test_main_worktree_is_kept(self):
        self.world.prs["trunk"] = [{"number": 1, "state": "MERGED", "headRefOid": HEAD}]
        self.sweep()
        self.assertEqual(self.world.removed, [])
        self.assertFalse(any(c[0] == "gh" for c in self.world.calls))

    def test_callers_own_worktree_is_kept(self):
        path = self.world.add("me")
        self.sweep(cwd=os.path.join(path, "app"))
        self.assertEqual(self.world.removed, [])

    def test_detached_head_is_kept(self):
        self.world.add("detached", branch="")
        out, err = self.sweep()
        self.assertEqual(self.world.removed, [])
        self.assertIn("detached (detached HEAD)", err)

    def test_throttle_is_respected(self):
        self.world.add("gallery-embed")
        self.sweep()
        self.assertEqual(len(self.world.removed), 1)
        self.world.add("second")
        self.world.calls.clear()
        out, err = self.sweep()
        self.assertIsNone(out)
        self.assertEqual(len(self.world.removed), 1)
        self.assertFalse(any(c[0] in ("orca", "gh") for c in self.world.calls))
        # Once the window has passed, it sweeps again.
        old = time.time() - hook.THROTTLE_SECONDS - 1
        os.utime(self.stamp, (old, old))
        self.sweep()
        self.assertEqual(len(self.world.removed), 2)

    def sweep_now(self):
        """Run `--now`. Return (exit code, stdout text, stderr text)."""
        out, err = io.StringIO(), io.StringIO()
        with mock.patch("os.getcwd", lambda: MAIN), mock.patch("sys.stdin", io.StringIO("")), \
                redirect_stdout(out), redirect_stderr(err):
            code = hook.main(["--now"])
        return code, out.getvalue(), err.getvalue()

    def test_now_ignores_the_throttle(self):
        self.sweep()  # claims the 10-minute slot
        self.world.add("gallery-embed")
        self.world.add("open-one", pr_state="OPEN")
        code, out, _ = self.sweep_now()
        self.assertEqual(code, 0)
        self.assertEqual(self.world.removed, [wt_path("gallery-embed")])
        self.assertIn("removed gallery-embed (PR #30)", out)
        self.assertIn("kept open-one (PR #30 is open)", out)
        self.assertTrue(self.pulled())

    def test_now_leaves_the_throttle_slot_free(self):
        self.sweep_now()
        self.assertFalse(os.path.exists(self.stamp))

    def test_now_reports_a_tool_error(self):
        self.world.add("gallery-embed")
        self.world.fail = "gh"
        code, out, err = self.sweep_now()
        self.assertEqual(code, 1)
        self.assertEqual(out, "")
        self.assertIn("gh exploded", err)
        self.assertEqual(self.world.removed, [])

    def test_tool_error_fails_open(self):
        for tool in ("gh", "orca", "git"):
            with self.subTest(tool=tool):
                if os.path.exists(self.stamp):
                    os.remove(self.stamp)
                self.world.fail = tool
                self.world.add(f"x-{tool}")
                out, err = self.sweep()
                self.assertIsNone(out)
                self.assertIn("hook stopped", err)
                self.assertEqual(self.world.removed, [])

    def test_unreadable_input_fails_open(self):
        out, err = io.StringIO(), io.StringIO()
        with mock.patch("sys.stdin", io.StringIO("not json")), redirect_stdout(out), redirect_stderr(err):
            self.assertEqual(hook.main([]), 0)
        self.assertEqual(out.getvalue(), "")

    def test_worktree_on_dev_is_kept_after_a_release(self):
        self.world.add("dev-checkout", branch="dev")
        self.sweep()
        self.assertEqual(self.world.removed, [])

    def test_main_checkout_on_dev_is_pulled(self):
        self.world.add("gallery-embed")
        self.world.main_branch = "dev"
        out, _ = self.sweep()
        self.assertTrue(self.pulled())
        self.assertIn("fast-forwarded dev", out["systemMessage"])

    def test_main_checkout_off_trunk_is_not_pulled(self):
        self.world.add("gallery-embed")
        self.world.main_branch = "feature"
        out, err = self.sweep()
        self.assertFalse(self.pulled())
        self.assertIn("did not pull", out["systemMessage"])

    def test_main_checkout_with_tracked_changes_is_not_pulled(self):
        self.world.add("gallery-embed")
        self.world.main_status = " M package.json\n"
        self.sweep()
        self.assertFalse(self.pulled())


if __name__ == "__main__":
    unittest.main()
