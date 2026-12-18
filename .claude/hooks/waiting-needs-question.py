"""Stop hook: a chat that waits on Brian must ask with a question card.

Orca shows a chat as needing Brian only while an AskUserQuestion card is open.
A turn that ends in text looks finished, so a report that starts
"WAITING ON YOU:" goes unnoticed. This hook blocks such a Stop once and tells
the agent to ask with AskUserQuestion.

It never blocks twice in a row (`stop_hook_active`), so an agent that can't ask
still gets to stop. Unreadable input lets the Stop through.

Usage: python -I waiting-needs-question.py   (reads the Stop JSON on stdin)
"""
import json
import re
import sys

# The marker the automation prompts prescribe, at the start of a line, with or without
# Markdown heading or bold. Case-sensitive: prose such as "Still waiting on you:" is fine.
MARKER_RE = re.compile(r"^[ \t]*(?:#+[ \t]+)?(?:\*\*|__)?WAITING ON YOU(?:\*\*|__)?:", re.MULTILINE)
FENCE_RE = re.compile(r"^[ \t]*```.*?^[ \t]*```", re.MULTILINE | re.DOTALL)

REASON = (
    "Your message says WAITING ON YOU, but no question is open, so Orca shows this chat as finished "
    "and Brian won't see it. Ask for what you need now with the AskUserQuestion tool (load it with "
    "ToolSearch if it is deferred): your recommended answer first, each option saying in one plain "
    "sentence what it does. Don't repeat the report. If you no longer need anything from Brian, or "
    "you can't use that tool, say so in one sentence and stop."
)


def decide(hook):
    """Return the JSON to print, or None to let the chat stop."""
    if hook.get("stop_hook_active"):
        return None
    message = hook.get("last_assistant_message")
    if not isinstance(message, str) or not MARKER_RE.search(FENCE_RE.sub("", message)):
        return None
    return {"decision": "block", "reason": REASON}


def main():
    try:
        # Claude Code sends UTF-8; on Windows sys.stdin would decode it as cp1252.
        hook = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    except Exception as e:
        print(f"waiting-needs-question hook skipped: unreadable input: {e}", file=sys.stderr)
        return 0
    out = decide(hook if isinstance(hook, dict) else {})
    if out:
        print(json.dumps(out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
