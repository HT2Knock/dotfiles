# Handoff notes-backed rollover eval

Pilot eval for candidate 2 from
`~/JT-notes/tech/opencode-handoff-budget-upstream.md`: a notes-backed context
rollover on golden tasks.

## Conditions

- `baseline`: the normal session with the current handoff tool.
- `rollover`: the same session plus a project plugin that adds guidance to
  keep the handoff note current and rewrites `event.messages` in the OpenCode
  V2 `context` hook. After `ROLLOVER_AT_MESSAGES` messages, the model gets the
  handoff note, the latest request, and the last complete recent message
  units. The full transcript stays in the session store and is reachable with
  `opencode.session.read` and `opencode.session.search`.

The plugin is based on OpenCode V2 `ctx.session.hook("context")`. The hook can
read and replace `event.messages`; each message has `role` and `content` parts
such as `text`, `tool-call`, and `tool-result`.

## Run it

```sh
cd ~/.config/opencode/evals/handoff-rollover
EVAL_TRIALS=1 EVAL_TASKS=review-portal-1401-standards ./run.sh
EVAL_ROOT=~/.cache/opencode-handoff-rollover-eval EVAL_TRIALS=3 \
  EVAL_TASKS=review-portal-1401-standards ./run.sh
```

The runner creates a temporary git worktree at the golden task `target`, writes
a separate handoff store per run, replaces the task workspace path with the
worktree, and records answer checks, rollover proof, and wall time.

## Status: 2027-01-01

Mechanism smoke test passed on a tiny fixture: the rollover plugin applied at
threshold 4 with keep 2, kept the first request plus the complete recent
tool-call unit, wrote `rollover-proof.json` with `applied: true`, and the model
completed the shell task.

The golden pilot on `review-portal-1401-standards` has no paired result yet.
The baseline trial read the 245 KB diff and then repeated provider timeouts
(`Timed out waiting for response headers`) for more than 10 minutes; it was
stopped and the worktree was removed. The runner now kills the full process
group on timeout. Rerun when the provider is stable, or start with a smaller
golden task before using the review task.
