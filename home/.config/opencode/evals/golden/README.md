# Golden set

Real tasks from the 4-18 Dec 2026 workload, for paired evals of harness
changes. Built from the five seed categories in the
[retro](../../../../../../JT-notes/tech/opencode-harness-retro-2026-12-18.md):
cutover query, UI wait case, long Go fix, review, and migration check.

`tasks.json` holds the tasks. Each task has:

- `id` and `category`
- `source_sessions`: the real sessions this task came from
- `prompt`: a standalone prompt for the task
- `workspace`: the repository or replay directory
- `base` and `target`: pins for a fresh worktree when the task changes code
- `check`: the evidence that proves the task is done
- `notes`: side effects, read-only rules, or setup

## Check the set

```sh
python3 ~/.config/opencode/evals/golden/validate.py
```

## Run a task

1. If the task names a `base` commit, make a fresh worktree at that commit.
   The live worktree paths can contain unrelated work.
2. Run two conditions with the same prompt and model. Change one harness item
   in one condition.
3. Keep the condition proof: for a prompt or skill change, the first request
   or the loaded skill text must differ. For a mechanical change, show the
   red check before the fix.
4. Store the run result and the check evidence. A change stays only when the
   check passes and the paired result is not worse.

The UI wait tasks use `../browse-stop/blank_server.py`. Start it on a free
port and replace `<PORT>` in the prompt. The browse stop rule has a runnable
paired check in `../browse-stop/run.sh`.
