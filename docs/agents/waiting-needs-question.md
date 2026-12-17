# Waiting needs a question card

Orca shows a chat as needing Brian only while an `AskUserQuestion` card is open. A chat that ends its turn with "WAITING ON YOU: ..." in text looks finished, and the question goes unnoticed. The automation prompts tell agents to use the card; this hook catches the ones that don't.

## What it does

`.claude/settings.json` registers a `Stop` hook that runs `.claude/hooks/waiting-needs-question.py`. If a line of the agent's last message starts with `WAITING ON YOU:` (bold or as a heading also counts), the hook blocks the Stop and tells the agent to ask with `AskUserQuestion`.

## What it lets through

- Any other ending, including `DONE: ...`, "Still waiting on you:" in a status report, and the marker inside a code block.
- The next Stop after a block, so an agent that can't use the tool isn't trapped.
- Everything, if the hook can't read its input or crashes.

## Limits

It recognises only that marker. A chat that ends with a question in other words still looks finished.

## Tests

```sh
python -I -m unittest discover -s .claude/hooks -p "test_*.py"
```

## Changing it

The hook is agent config. A human merges changes to it.
