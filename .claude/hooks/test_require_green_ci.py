"""Tests for require-green-ci.py. No network: gh and git are mocked.

Run from the repo root:
  python -I -m unittest discover -s .claude/hooks -p "test_*.py"
"""
import importlib.util
import io
import json
import pathlib
import unittest
from contextlib import redirect_stderr
from unittest import mock

_spec = importlib.util.spec_from_file_location(
    "require_green_ci", pathlib.Path(__file__).with_name("require-green-ci.py"))
hook = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(hook)

HEAD = "a" * 40
DONE = ("orca orchestration send --from orca_session_id:x --type worker_done --subject 'ok' "
        "--body 'did it' --task-id t --dispatch-id d")


def ci_run(status="COMPLETED", conclusion="SUCCESS", name="ci"):
    return {"__typename": "CheckRun", "name": name, "status": status, "conclusion": conclusion}


def pr(rollup, head=HEAD):
    return json.dumps({"number": 40, "url": "https://github.com/bmsimp/deck/pull/40",
                       "headRefOid": head, "statusCheckRollup": rollup})


def fake_run(pr_json=None, gh_error=None, head=HEAD, branch="chore/x", ahead="2", git_error=None):
    calls = []

    def run(args, cwd):
        calls.append(args)
        if args[0] == "gh":
            if gh_error:
                raise hook.ToolError(gh_error)
            return pr_json
        if args[:2] == ["git", "rev-list"]:
            if git_error:
                raise hook.ToolError(git_error)
            assert args[2:] == ["--count", "HEAD", "--not", "origin/trunk", "origin/dev"], args
            return ahead + "\n"
        if args[:2] == ["git", "rev-parse"]:
            return head + "\n"
        if args[:2] == ["git", "branch"]:
            return branch + "\n"
        raise AssertionError(f"unexpected call {args}")

    run.calls = calls
    return run


def decide(command, run, tool="Bash"):
    with mock.patch.object(hook, "run", run), redirect_stderr(io.StringIO()) as err:
        out = hook.decide({"tool_name": tool, "cwd": "/repo", "tool_input": {"command": command}})
    return out, err.getvalue()


def reason(out):
    assert out["hookSpecificOutput"]["permissionDecision"] == "deny"
    assert out["hookSpecificOutput"]["hookEventName"] == "PreToolUse"
    return out["hookSpecificOutput"]["permissionDecisionReason"]


class Passthrough(unittest.TestCase):
    def test_unrelated_command_passes_without_calling_gh(self):
        run = fake_run(pr("unused"))
        for cmd in ["npm test", "git push", "orca orchestration check",
                    "orca orchestration send --type escalation --body 'about worker_done'",
                    "orca orchestration ask --question 'may I send worker_done?'",
                    "gh pr create --body 'runs `orchestration send --type worker_done`'"]:
            self.assertEqual(decide(cmd, run), (None, ""), cmd)
        self.assertEqual(run.calls, [])

    def test_blocked_and_failed_outcomes_pass_without_calling_gh(self):
        run = fake_run(pr([ci_run(conclusion="FAILURE")]))
        for outcome in ["blocked", "failed", "'blocked'", "=failed"]:
            sep = "" if outcome.startswith("=") else " "
            out, _ = decide(f"{DONE} --outcome{sep}{outcome}", run)
            self.assertIsNone(out, outcome)
        self.assertEqual(run.calls, [])

    def test_succeeded_with_green_ci_passes(self):
        run = fake_run(pr([ci_run(name="lint", conclusion="FAILURE"), ci_run()]))
        self.assertEqual(decide(DONE + " --outcome succeeded", run), (None, ""))

    def test_green_status_context_passes(self):
        run = fake_run(pr([{"__typename": "StatusContext", "context": "ci", "state": "SUCCESS"}]))
        self.assertEqual(decide(DONE + " --outcome succeeded", run), (None, ""))

    def test_powershell_command_is_gated_too(self):
        run = fake_run(pr([ci_run(conclusion="FAILURE")]))
        ps = "& 'C:\\bin\\orca.exe' orchestration send --from x --type worker_done --body @'\nmultiline\n'@ --outcome succeeded"
        out, _ = decide(ps, run, tool="PowerShell")
        self.assertIn("failing `ci` check", reason(out))


class Deny(unittest.TestCase):
    def test_red_ci_denies(self):
        out, _ = decide(DONE + " --outcome succeeded", fake_run(pr([ci_run(conclusion="FAILURE")])))
        r = reason(out)
        self.assertIn("PR #40", r)
        self.assertIn("failing `ci` check", r)
        self.assertIn("--outcome blocked", r)
        self.assertIn("push", r)

    def test_pending_ci_denies(self):
        out, _ = decide(DONE + " --outcome succeeded", fake_run(pr([ci_run(status="IN_PROGRESS", conclusion="")])))
        self.assertIn("still running", reason(out))

    def test_missing_ci_denies(self):
        out, _ = decide(DONE + " --outcome succeeded", fake_run(pr([ci_run(name="lint")])))
        self.assertIn("no `ci` check", reason(out))
        out, _ = decide(DONE + " --outcome succeeded", fake_run(pr([])))
        self.assertIn("no `ci` check", reason(out))

    def test_no_outcome_is_treated_as_succeeded(self):
        out, _ = decide(DONE, fake_run(pr([ci_run(conclusion="FAILURE")])))
        self.assertIn("failing", reason(out))

    def test_no_pr_denies(self):
        run = fake_run(gh_error='gh pr view failed: no pull requests found for branch "chore/x"')
        out, _ = decide(DONE + " --outcome succeeded", run)
        r = reason(out)
        self.assertIn("no PR", r)
        self.assertIn("chore/x", r)
        self.assertIn("gh pr create --repo bmsimp/deck", r)

    def test_detached_head_denies_without_calling_gh(self):
        run = fake_run(pr([ci_run()]), branch="")
        out, _ = decide(DONE, run)
        self.assertIn("detached HEAD", reason(out))
        self.assertFalse([c for c in run.calls if c[0] == "gh"])

    def test_gh_is_asked_for_the_current_branch_on_the_fork(self):
        run = fake_run(pr([ci_run()]), branch="chore/green-ci-hook")
        decide(DONE, run)
        gh = [c for c in run.calls if c[0] == "gh"][0]
        self.assertEqual(gh[:6], ["gh", "pr", "view", "chore/green-ci-hook", "--repo", "bmsimp/deck"])

    def test_head_mismatch_denies(self):
        out, _ = decide(DONE + " --outcome succeeded", fake_run(pr([ci_run()], head="b" * 40)))
        r = reason(out)
        self.assertIn("local HEAD is aaaaaaaaa", r)
        self.assertIn("Push", r)


class NothingToShip(unittest.TestCase):
    NO_PR = 'gh pr view failed: no pull requests found for branch "x"'

    def test_on_trunk_with_no_pr_allows(self):
        run = fake_run(gh_error=self.NO_PR, branch="trunk", ahead="0")
        self.assertEqual(decide(DONE + " --outcome succeeded", run), (None, ""))
        self.assertFalse([c for c in run.calls if c[0] == "gh"])

    def test_branch_with_no_commits_ahead_and_no_pr_allows(self):
        run = fake_run(gh_error=self.NO_PR, branch="research/x", ahead="0")
        self.assertEqual(decide(DONE, run), (None, ""))
        self.assertFalse([c for c in run.calls if c[0] == "gh"])

    def test_detached_head_on_trunk_allows(self):
        self.assertEqual(decide(DONE, fake_run(branch="", ahead="0")), (None, ""))

    def test_branch_with_commits_ahead_and_no_pr_denies(self):
        out, _ = decide(DONE, fake_run(gh_error=self.NO_PR, branch="chore/x", ahead="3"))
        self.assertIn("no PR", reason(out))


class FailOpen(unittest.TestCase):
    def test_rev_list_error_fails_open(self):
        for err in ["git rev-list --count failed: unknown revision origin/trunk", "git not found"]:
            out, note = decide(DONE, fake_run(gh_error="unused", git_error=err))
            self.assertIsNone(out)
            self.assertIn("fail open", note)


    def test_gh_error_fails_open_with_note(self):
        out, err = decide(DONE + " --outcome succeeded", fake_run(gh_error="gh pr view failed: HTTP 502"))
        self.assertIsNone(out)
        self.assertIn("fail open", err)

    def test_gh_missing_or_timeout_fails_open(self):
        for msg in ["gh not found", "gh pr view timed out"]:
            out, err = decide(DONE, fake_run(gh_error=msg))
            self.assertIsNone(out)
            self.assertIn(msg, err)

    def test_garbage_gh_output_fails_open(self):
        out, err = decide(DONE, fake_run("not json"))
        self.assertIsNone(out)
        self.assertIn("fail open", err)

    def test_run_reports_missing_executable(self):
        with mock.patch.object(hook.shutil, "which", return_value=None):
            with self.assertRaisesRegex(hook.ToolError, "gh not found"):
                hook.run(["gh", "pr", "view"], None)


if __name__ == "__main__":
    unittest.main()
