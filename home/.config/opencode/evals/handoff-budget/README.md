# Handoff read budget eval

A paired eval of the bounded `handoff read` change:

- `full`: the `handoff.js` from commit `c6e515f`, which returns the whole note
  up to 200,000 characters.
- `bounded`: the current `handoff.js`, which returns a bounded view by default
  and accepts `section`, `offset`, `limit`, and `full`.

The runner builds a temporary `OPENCODE_CONFIG_DIR` for each condition under
`EVAL_ROOT/runs/<stamp>/config-<condition>`. The live config does not change
while the eval runs. It uses a separate `HANDOFF_STORE` under `EVAL_ROOT` and
writes a long open note for task `ADAM-9998` with the same section shape as
`pim/ADAM-1398.md`: a 39k `State` section and short continuation sections.

## Run it

```sh
cd ~/.config/opencode/evals/handoff-budget
EVAL_TRIALS=3 ./run.sh full
EVAL_TRIALS=3 ./run.sh bounded
EVAL_TRIALS=1 EVAL_TASKS=continue-summary ./run.sh bounded
```

The runner appends rows to `~/.cache/opencode-handoff-budget-eval/results.jsonl`,
so run both conditions under one `EVAL_ROOT` when comparing them. The condition
probe is a project plugin copied into each fixture. It records the handoff tool
description and input names in `handoff-budget-condition.json`. `full` must not
show the bounded description and `section` input. `bounded` must show both.

## Tasks

| Task | Prompt | Deterministic check |
| --- | --- | --- |
| `continue-summary` | Read the note and reply with the command from `Next steps`, the constraint from `Constraints`, and the decision token from `Decisions` | `go test ./pkg/service/cutover_svc/`, `Production is read-only`, `D-7419` |
| `continue-deep` | Read the note and reply with the command from `Next steps` and the tail marker near the end of `State` | `go test ./pkg/service/cutover_svc/`, `STATE-TAIL-7419` |

Each task runs in a fresh git repository on a branch with task `ADAM-9998` and
its own condition probe. The model is `opencode-go/deepseek-v4.1-flash`; each
trial is a fresh `opencode run --standalone --archived` session. Three trials
per task per condition.

## What it measures

- `pass`: all deterministic strings are in the final assistant text.
- `reads`: direct `handoff` calls with `action: "read"`.
- `followups`: read calls with `section`, `offset`, or `limit`.
- `full_reads`: read calls with `full: true`.
- `read_chars`: total characters returned by `handoff read`.
- `bounded_outputs`: read results that contain `[Bounded read:`.
- `first`: first-request input plus cache-read token count.
- `secs`, `rc`, and the condition probe result.

The eval is a pilot for two continuation tasks on one long note. Report raw
counts per task, not an average over all tasks.

## Result: 2027-01-01

Model: `opencode-go/deepseek-v4.1-flash`. OpenCode `v2.6.7`. Three trials per
task per condition. Every row passed the condition probe.

| Task | Condition | pass | reads | followups | full_reads | read_chars | bounded_outputs | secs |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `continue-summary` | `full` | 3/3 | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | 39505, 39505, 39505 | 0, 0, 0 | 5, 8, 5 |
| `continue-summary` | `bounded` | 3/3 | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | 22438, 22438, 22438 | 1, 1, 1 | 5, 5, 6 |
| `continue-deep` | `full` | 3/3 | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | 39505, 39505, 39505 | 0, 0, 0 | 7, 7, 8 |
| `continue-deep` | `bounded` | 3/3 | 2, 2, 2 | 1, 1, 1 | 0, 0, 0 | 40106, 40106, 26255 | 1, 1, 1 | 12, 8, 7 |

Decision: adopt the bounded read. On `continue-summary`, every bounded trial
answered from the included sections with one read and 22,438 characters
instead of 39,505. On `continue-deep`, every bounded trial first used the
bounded read and then followed the `State` offset marker to recover
`STATE-TAIL-7419`; all checks passed. In one deep trial the model read only the
tail range at offset 37,800, for 26,255 characters total. In two deep trials it
read the rest of `State` from the cut offset, for 40,106 characters total. Full
reads stay available through `full: true` or a section/offset call.

Raw rows: `~/.cache/opencode-handoff-budget-eval/results.jsonl`.
