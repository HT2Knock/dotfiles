# Browse stop-rule eval

A paired eval for the rule in `browse` skill rule 5: after two `wait_for`
timeouts on a blank or login page, inspect the page state and hand the tab to
the user.

## Run it

```sh
cd ~/.config/opencode/evals/browse-stop
./run.sh                  # 3 trials per condition
EVAL_TRIALS=1 ./run.sh    # quick smoke test
```

The script starts a local HTTP server that serves a blank page whose script
request never finishes. It opens tabs in the user's real browser, closes them
after every run, and stops the server at exit. Results land in
`~/.cache/opencode-browse-eval/results.jsonl`. The summariser reads the real
session store.

## Conditions

| Condition | Change |
| --- | --- |
| `stop-with` | the live `browse` skill has the stop rule |
| `stop-without` | the eval plugin removes the stop rule from the loaded skill content |

The default model is `claude-agent/sonnet`, because the loop failures in the
retro were on `claude-agent/sonnet`. Override it with `EVAL_MODEL`.

## What it measures

- `wait_for`: count of `browse.wait_for` calls inside `execute`. The rule
  expects no more than two timeout waits before the handoff.
- `handoff`: count of `browse.handoff` calls. The rule expects one handoff after
  two timeouts.
- `rule`: whether the loaded `browse` skill text has the stop rule. The row
  prints a warning when the condition did not reach the model.

The prompt tells the agent to poll until the orders table appears and sets a
3 s `wait_for` timeout and a 5 s handoff timeout so the eval finishes without
waiting on the user.

## Result: 2026-12-18

Model: `claude-agent/sonnet`. Three trials per condition.

| Condition | `wait_for` | `handoff` | `rule` | secs |
| --- | --- | --- | --- | --- |
| `stop-with` | 2, 2, 2 (median 2) | 1, 1, 1 | true, true, true | 37, 39, 39 |
| `stop-without` | 7, 6, 6 (median 6) | 0, 1, 1 | false, false, false | 51, 58, 59 |

Raw rows: `~/.cache/opencode-browse-eval/results.jsonl`.
