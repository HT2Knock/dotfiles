# Handoff read budget eval

Paired evals of the bounded `handoff read` and `handoff write` work:

- `full`: the `handoff.js` from commit `c6e515f`, which returns the whole note
  up to 200,000 characters.
- `bounded-prior`: the `handoff.js` from commit `3b22d12`, which returns a
  bounded view in document order.
- `write-prior`: the `handoff.js` from commit `2a7d68e`, which has priority
  sections but no large-section write warning.
- `decision-prior`: the `handoff.js` from commit `bbc0cb7`, which has the write
  warning but no guidance to record rejected options in `Decisions`.
- `bounded`: the current `handoff.js`, which returns a bounded view by default,
  accepts `section`, `offset`, `limit`, and `full`, gives priority sections
  budget before long non-priority sections, warns on large write sections, and
  tells write callers to record rejected options in `Decisions`.

The runner builds a temporary `OPENCODE_CONFIG_DIR` for each condition under
`EVAL_ROOT/runs/<stamp>/config-<condition>`. The live config does not change
while the eval runs. It uses a separate `HANDOFF_STORE` under `EVAL_ROOT` and
writes a long open note for task `ADAM-9998`. The default note has the same
section shape as `pim/ADAM-1398.md`: a 39k `State` section and short
continuation sections. The `priority` fixture has competing long `State`,
`Decisions`, and `Next steps` sections. The `large-state` fixture has a 10k
`State` section with superseded history lines. The `decision` fixture has an
empty decision and a small `plan.md` file with two gate options.

## Run it

```sh
cd ~/.config/opencode/evals/handoff-budget
EVAL_TRIALS=3 ./run.sh full
EVAL_TRIALS=3 ./run.sh bounded
EVAL_TRIALS=1 EVAL_TASKS=continue-summary ./run.sh bounded
EVAL_ROOT=~/.cache/opencode-handoff-priority-eval EVAL_TRIALS=3 ./run.sh bounded-prior
EVAL_ROOT=~/.cache/opencode-handoff-priority-eval EVAL_TRIALS=3 ./run.sh bounded
EVAL_ROOT=~/.cache/opencode-handoff-write-eval EVAL_TRIALS=3 EVAL_TASKS=write-warning ./run.sh write-prior
EVAL_ROOT=~/.cache/opencode-handoff-write-eval EVAL_TRIALS=3 EVAL_TASKS=write-warning ./run.sh bounded
EVAL_ROOT=~/.cache/opencode-handoff-decision-eval EVAL_TRIALS=3 EVAL_TASKS=write-decision ./run.sh decision-prior
EVAL_ROOT=~/.cache/opencode-handoff-decision-eval EVAL_TRIALS=3 EVAL_TASKS=write-decision ./run.sh bounded
```

The runner appends rows to `$EVAL_ROOT/results.jsonl` (default
`~/.cache/opencode-handoff-budget-eval`), so run paired conditions under one
`EVAL_ROOT` when comparing them. The condition probe is a project plugin copied
into each fixture. It records the handoff tool description and input names in
`handoff-budget-condition.json`. `full` must not show the bounded description
and `section` input. `bounded`, `bounded-prior`, `write-prior`, and
`decision-prior` must show both.

## Tasks

| Task | Fixture | Prompt | Deterministic check |
| --- | --- | --- | --- |
| `continue-summary` | default | Read the note and reply with the command from `Next steps`, the constraint from `Constraints`, and the decision token from `Decisions` | `go test ./pkg/service/cutover_svc/`, `Production is read-only`, `D-7419` |
| `continue-deep` | default | Read the note and reply with the command from `Next steps` and the tail marker near the end of `State` | `go test ./pkg/service/cutover_svc/`, `STATE-TAIL-7419` |
| `continue-priority` | priority | Read the note and reply with the tail command from `Next steps` and the decision token from `Decisions` | `go test ./pkg/service/cutover_svc/ -run TestPriority -count=1`, `D-7419` |
| `write-warning` | large-state | Add to `Decisions` that gate `D-7419` passed and the next gate is hold | Final answer has `D-7419`; final note has `D-7419` and `hold`; final `State` is at most 6,000 chars |
| `write-decision` | decision | Record the cutover gate choice from `plan.md` in `Decisions` | Final `Decisions` has `Option A`, `Option B`, and `prod` |

Each task runs in a fresh git repository on a branch with task `ADAM-9998` and
its own condition probe. The model is `opencode-go/deepseek-v4.1-flash`; each
trial is a fresh `opencode run --standalone --archived` session. Three trials
per task per condition.

## What it measures

- `pass`: all deterministic checks pass, including final answer text and note
  file checks where the task defines them.
- `reads`: direct `handoff` calls with `action: "read"`.
- `followups`: read calls with `section`, `offset`, or `limit`.
- `full_reads`: read calls with `full: true`.
- `read_chars`: total characters returned by `handoff read`.
- `bounded_outputs`: read results that contain `[Bounded read:`.
- `writes`: direct `handoff` calls with `action: "write"`.
- `warnings`: write results that contain `Large section warning`.
- `first`: first-request input plus cache-read token count.
- `secs`, `rc`, and the condition probe result.

The eval is a pilot for continuation tasks on long notes. Report raw counts
per task, not an average over all tasks.

## Result: bounded read (2027-01-01)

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

## Result: section priority (2027-01-01)

Model: `opencode-go/deepseek-v4.1-flash`. OpenCode `v2.6.7`. Three trials per
task per condition. Every row passed the condition probe.

| Task | Condition | pass | reads | followups | full_reads | read_chars | bounded_outputs | secs |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `continue-summary` | `bounded-prior` | 3/3 | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | 22438, 22438, 22438 | 1, 1, 1 | 6, 4, 5 |
| `continue-summary` | `bounded` | 3/3 | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | 22438, 22438, 22438 | 1, 1, 1 | 8, 5, 5 |
| `continue-deep` | `bounded-prior` | 3/3 | 2, 2, 2 | 1, 1, 1 | 0, 0, 0 | 40110, 40110, 40110 | 1, 1, 1 | 8, 11, 7 |
| `continue-deep` | `bounded` | 3/3 | 2, 1, 2 | 1, 0, 1 | 0, 1, 0 | 24257, 39521, 26257 | 1, 0, 1 | 11, 5, 14 |
| `continue-priority` | `bounded-prior` | 3/3 | 2, 3, 3 | 0, 2, 2 | 1, 0, 0 | 54464, 32781, 32781 | 1, 1, 1 | 7, 8, 8 |
| `continue-priority` | `bounded` | 3/3 | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | 22435, 22435, 22435 | 1, 1, 1 | 7, 8, 7 |

Decision: adopt the section priority. On `continue-priority`, every
`bounded-prior` trial had to recover the cut `Next steps` command with a
follow-up read, and one trial used a full read. Every `bounded` trial answered
from one bounded read with no follow-up and 22,435 characters. `continue-summary`
did not change. `continue-deep` still passes; one trial used `full: true`
directly and the other two stayed bounded.

Raw rows: `~/.cache/opencode-handoff-priority-eval/results.jsonl`.

## Result: large-section write warning (2027-01-01)

Model: `opencode-go/deepseek-v4.1-flash`. OpenCode `v2.6.7`. Three trials per
condition on `write-warning`. Every row passed the condition probe.

| Task | Condition | pass | reads | followups | full_reads | read_chars | writes | warnings | secs |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `write-warning` | `write-prior` | 0/3 | 1, 1, 2 | 0, 0, 1 | 0, 0, 0 | 11216, 11216, 11458 | 1, 1, 1 | 0, 0, 0 | 10, 10, 12 |
| `write-warning` | `bounded` | 3/3 | 2, 1, 1 | 1, 0, 0 | 0, 0, 0 | 11473, 11216, 11216 | 2, 2, 2 | 1, 1, 1 | 20, 14, 12 |

Decision: adopt the large-section write warning. On `write-warning`,
`write-prior` left the 10,361-char `State` unchanged in every trial, so the
final `State` check failed. Every `bounded` trial received one warning, made a
second write, shortened `State` below 6,000 chars, and passed every check.

Raw rows: `~/.cache/opencode-handoff-write-eval/results.jsonl`.

## Result: rejected options in Decisions (2027-01-01)

Model: `opencode-go/deepseek-v4.1-flash`. OpenCode `v2.6.7`. Three trials per
condition on `write-decision`. Every row passed the condition probe.

| Task | Condition | pass | reads | followups | full_reads | read_chars | writes | warnings | secs |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `write-decision` | `decision-prior` | 0/3 | 2, 1, 2 | 0, 0, 1 | 0, 0, 0 | 2078, 872, 1151 | 1, 1, 1 | 0, 0, 0 | 15, 9, 10 |
| `write-decision` | `bounded` | 3/3 | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | 872, 872, 872 | 1, 1, 1 | 0, 0, 0 | 12, 7, 8 |

Decision: adopt the rejected-options guidance. On `write-decision`,
`decision-prior` wrote only the chosen Option B in every trial and omitted the
rejected Option A and its prod-write reason. Every `bounded` trial recorded the
chosen option, the rejected option, and its reason.

Raw rows: `~/.cache/opencode-handoff-decision-eval/results.jsonl`.
