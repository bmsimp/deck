"""Tests for waiting-needs-question.py.

Run from the repo root:
  python -I -m unittest discover -s .claude/hooks -p "test_*.py"
"""
import json
import pathlib
import subprocess
import sys
import unittest

HOOKS = pathlib.Path(__file__).parent
SCRIPT = HOOKS / "waiting-needs-question.py"


def stop(raw):
    """Run the hook the way Claude Code does and return its parsed output, or None."""
    p = subprocess.run([sys.executable, "-I", str(SCRIPT)], input=raw, capture_output=True, timeout=30)
    assert p.returncode == 0, p.stderr
    return json.loads(p.stdout) if p.stdout.strip() else None


def ending(message, active=False):
    return stop(json.dumps({"hook_event_name": "Stop", "stop_hook_active": active,
                            "last_assistant_message": message}, ensure_ascii=False).encode("utf-8"))


class WaitingNeedsQuestion(unittest.TestCase):
    def test_registered_as_a_stop_hook(self):
        settings = json.loads((HOOKS.parent / "settings.json").read_text(encoding="utf-8"))
        args = [h["args"][-1] for group in settings["hooks"]["Stop"] for h in group["hooks"]]
        self.assertIn("${CLAUDE_PROJECT_DIR}/.claude/hooks/waiting-needs-question.py", args)

    def test_waiting_report_is_blocked(self):
        out = ending("WAITING ON YOU: decide whether to merge PR 99 \u2192 `dev`.\n\n- **CI:** passed")
        self.assertEqual(out["decision"], "block")
        self.assertIn("AskUserQuestion", out["reason"])

    def test_marker_after_a_preamble_or_in_markdown_is_blocked(self):
        for message in ("All checks are green.\n\nWAITING ON YOU: merge PR 97?",
                        "**WAITING ON YOU:** merge PR 97?", "**WAITING ON YOU**: merge PR 97?",
                        "## WAITING ON YOU: merge PR 97?"):
            with self.subTest(message):
                self.assertEqual(ending(message)["decision"], "block")

    def test_second_stop_in_a_row_is_allowed(self):
        self.assertIsNone(ending("WAITING ON YOU: merge PR 97?", active=True))

    def test_other_endings_are_allowed(self):
        for message in ("DONE: bookmarks are merged into `dev`.",
                        "Two PRs are done.\n\n**Still waiting on you:**\n- Merge #30",
                        'The report starts with "WAITING ON YOU: <question>".',
                        "The format is:\n```\nWAITING ON YOU: <question>\n```\nThat's all.", ""):
            with self.subTest(message):
                self.assertIsNone(ending(message))

    def test_unexpected_input_is_allowed(self):
        for raw in (b"", b"not json", b"[]", b"{}", b'{"last_assistant_message": null}'):
            with self.subTest(raw):
                self.assertIsNone(stop(raw))


if __name__ == "__main__":
    unittest.main()
