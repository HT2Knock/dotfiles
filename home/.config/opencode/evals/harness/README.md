# Harness eval

An A/B test of one harness rule on one task, using the real OpenCode CLI and
the real session store. Written for the audit in
`JT-notes/tech/opencode-harness-audit.md`.

## Run it

```sh
cd ~/.config/opencode/evals/harness
./run.sh                  # 3 trials per condition, 12 runs
EVAL_TRIALS=1 ./run.sh    # quick smoke test
```

Results land in `~/.cache/opencode-harness-eval/results.jsonl`. The summariser
reads the same store as a normal session.

## What it measures

| Condition | Change | Task |
| --- | --- | --- |
| `verify-with` / `verify-without` | global `AGENTS.md` present / stripped | fix a rounding bug; did the agent run the tests |
| `chain-with` / `chain-without` | built-in no-chaining line injected / absent | count call sites; how often does the shell command chain |

The `without` condition for the global file uses a plugin in the fixture repo,
so the real config is never edited. The chaining line is absent from every
session because `plugins/strip-no-chaining.js` removes it; the `with`
condition injects it back.

## Check the condition first

Read the `first=` token count before you trust a result. It must differ
between the conditions. If both match, the plugin did not load and the run
measured nothing. This happened in the first pim eval.

## Add a task

1. Add a fixture builder to `make-fixture.py`, or point `EVAL_ROOT/base` at
   another repo.
2. Add a prompt and a `run_one` pair to `run.sh`.
3. Add a column to `summarise.py`.

Keep every case checkable: a test command, an exact file name, or an answer
with a fixed token. Three trials can see a large effect only; for a small one
use ten or more.
