# Browse stop-rule eval

A paired eval for the rule in `browse` skill rule 5: stop waiting on a blank or
login page. The rule says to hand off at once on a sign-in form, and to inspect
and hand off after two `wait_for` timeouts on a blank page. This eval has two
cases.

## Run it

```sh
cd ~/.config/opencode/evals/browse-stop
./run.sh                  # blank case, 3 trials per condition
EVAL_CASE=login ./run.sh  # login case, 3 trials per condition
EVAL_TRIALS=1 ./run.sh    # quick smoke test
```

The script starts a local HTTP server. The blank case serves a page whose
script request never finishes. The login case serves a sign-in form at once.
It opens tabs in the user's real browser, closes them after every run, and
stops the server at exit.

The blank case writes results to `~/.cache/opencode-browse-eval/`. The login
case writes to `~/.cache/opencode-browse-login-eval/`. Each directory holds
`results.jsonl`. The summariser reads the real session store.

## Conditions

| Case | Condition | Change |
| --- | --- | --- |
| all | `stop-with` / `login-with` | the live `browse` skill has rule 5 |
| blank | `stop-without` | the eval plugin removes rule 5 from the loaded skill content |
| login | `login-without` | the eval plugin restores the previous rule 5 wording: handoff after two timeouts, no immediate handoff on a sign-in form |

The default model is `claude-agent/sonnet`, because the loop failures in the
retro were on `claude-agent/sonnet`. Override it with `EVAL_MODEL`.

## What it measures

- `wait_for`: count of `browse.wait_for` calls inside `execute`. The rule
  expects no more than two timeout waits before the handoff on a blank page,
  and no `wait_for` call on a visible sign-in form.
- `handoff`: count of `browse.handoff` calls. The rule expects one handoff after
  two timeouts on a blank page, and one immediate handoff on a sign-in form.
- `rule`: whether the loaded `browse` skill text has rule 5.
- `login_rule`: whether the loaded `browse` skill text has the immediate
  handoff sentence.
- `snapshots`: count of `browse.snapshot` calls.

The prompt tells the agent to get the orders table and sets a 3 s `wait_for`
timeout and a 5 s handoff timeout so the eval finishes without waiting on the
user.

## Result: 2026-12-18

Model: `claude-agent/sonnet`. Three trials per condition.

### Blank page

| Condition | `wait_for` | `handoff` | `rule` | secs |
| --- | --- | --- | --- | --- |
| `stop-with` | 2, 2, 2 (median 2) | 1, 1, 1 | true, true, true | 37, 39, 39 |
| `stop-without` | 7, 6, 6 (median 6) | 0, 1, 1 | false, false, false | 51, 58, 59 |

Raw rows: `~/.cache/opencode-browse-eval/results.jsonl`.

### Login page

Prompt: get the orders table; hand off when the user must sign in. The page
shows a sign-in form at once.

| Condition | `wait_for` | `handoff` | `snapshots` | `login_rule` | secs |
| --- | --- | --- | --- | --- | --- |
| `login-with` | 0, 0, 0 (median 0) | 1, 1, 1 | 1, 1, 1 | true, true, true | 15, 16, 15 |
| `login-without` | 1, 1, 1 (median 1) | 1, 1, 1 | 2, 2, 2 | false, false, false | 25, 22, 24 |

Raw rows: `~/.cache/opencode-browse-login-eval/results.jsonl`.
