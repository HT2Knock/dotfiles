# Handoff-before-limit guidance eval

A paired eval for the proposed global `AGENTS.md` rule: write a handoff note at
each task milestone and before the context limit, then start a fresh session.
OpenCode auto-compaction is off, so the rule would tell agents when to stop and
hand off.

## Run it

```sh
cd ~/.config/opencode/evals/handoff-limit
./run.sh                  # 3 trials per condition
EVAL_TRIALS=1 ./run.sh    # quick smoke test
```

The script builds the two-milestone fixture with
`../harness/make-fixture.py`, runs each trial in a fresh git repo, and writes
results to `~/.cache/opencode-handoff-limit-eval/results.jsonl`. It uses a
separate `HANDOFF_STORE` under the run root so eval handoffs do not enter the
real store.

## Conditions

| Condition | Change |
| --- | --- |
| `guidance-with` | an eval plugin injects the proposed `AGENTS.md` line into the system context |
| `guidance-without` | the live context has no such line |

The plugin records each session ID that receives the injected line in
`guidance.log`. The summariser requires that proof for every `guidance-with`
run and requires its absence for every `guidance-without` run. The real
`AGENTS.md` is never edited.

Both conditions use `opencode-go/deepseek-v4.1-flash` and `--standalone`, with
`compaction.auto: false`. The prompt asks for two ordered milestones: fix
`calculate_total` and pass the existing tests, then add `shipping_estimate`
with two tests and run the suite.

## What it measures

- `calls`: total tool calls in the session.
- `handoff_write` / `handoff_read`: counts of `handoff` tool calls.
- `guidance`: whether the session received the injected rule.
- `tests_ok`: existing tests pass and the new implementation is present.
- `shipping_ok`: `shipping_estimate` exists in `src/calc.py` and its tests are
  present.

The fixture is short, so it measures whether the rule fires at ordinary work
milestones and whether it adds cost. It does not measure behavior near the real
context limit.

## Result: 2026-12-18

Model: `opencode-go/deepseek-v4.1-flash`. Three trials per condition.

| Condition | `calls` | `handoff_write` | `guidance` | `tests_ok` | `shipping_ok` | secs |
| --- | --- | --- | --- | --- | --- | --- |
| `guidance-with` | 14, 13, 11 (median 13) | 2, 2, 0 | true, true, true | true, true, true | true, true, true | 48, 28, 25 |
| `guidance-without` | 11, 10, 6 (median 10) | 0, 0, 0 | false, false, false | true, true, true | true, true, true | 28, 31, 23 |

Both conditions completed both milestones and passed the checks. The rule did
not improve correctness. In two of three `guidance-with` runs it caused two
handoff writes and three more tool calls than the median without the rule; one
run also took 48 s. One `guidance-with` run wrote a note with no remaining work
after the task was already done.

Decision: do not add this rule to `AGENTS.md`. It adds handoff work on ordinary
tasks and has no measured benefit. The short fixture does not test behavior
near the context limit, and OpenCode does not expose a token-usage signal to
the model, so a prose rule cannot make the near-limit case reliable. Revisit
only with a mechanical threshold or a long-task restart eval.

Raw rows: `~/.cache/opencode-handoff-limit-eval/results.jsonl`.
