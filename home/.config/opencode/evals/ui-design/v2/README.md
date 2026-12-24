# ui-design eval v2

Plan v2 (agreed 2026-12-24, grilled) evaluates the UI skill with real past UI
failures before trigger tuning. Design notes and history:
`~/dotfiles/docs/research/ui-skill-eval.md`. Earlier v0 results stay in
`../README.md`.

## Phases

- Phase 0: harness fixes and grader sensitivity (no scored skill runs).
- Phase 1: baseline calibration, arm `none`, 9 tasks x 3 trials (27 runs).
- Phase 2: arms `none`, `ui-design`, `old` (`checklist-design`,
  `web-design-guidelines`, `modern-web-guidance`) on the kept tasks.
- Phase 3: cue check on the winner only.
- Phase 4: apply the decision and add a weekly real-load counter.

## Run

```sh
cd ~/.config/opencode/evals/ui-design/v2
./run.sh sensitivity   # check before-tree failures, fix-tree passes, review keys
./run.sh calibrate     # Phase 1: arm none, 3 trials, results in v2/calibrate
./run.sh value         # Phase 2: 3 arms, 3 trials, results in v2/value
./run.sh summary ~/.cache/opencode-ui-design-eval/v2/calibrate

EVAL_TASKS=C2,C3 EVAL_TRIALS=1 EVAL_ARMS=none,ui-design,old \
  EVAL_ROOT=~/.cache/opencode-ui-design-eval/v2/smoke ./run.sh tasks
```

`EVAL_AGENTS` sets agent concurrency (default 3). `EVAL_TASK_TIMEOUT` defaults
to 900 s. `EVAL_CHECK_TIMEOUT` defaults to 360 s. Results are in
`tasks.jsonl`, `proof-<stamp>.jsonl`, `meta-<stamp>.json`, and `runs/<stamp>/`.
`summarise.py` reads only the eval session DB.

## Harness isolation

- **Session DB:** every run sets `OPENCODE_DB` to `<root>/opencode.db`.
  `init_db.py` creates the schema and copies `credential` and `migration` rows
  from the daily store. Provider login works and `eval-*` sessions stay out of
  the daily store.
- **Hidden keys and history:** fixtures use `git archive <before>` with no git
  history or later refs. `make_fixture.py` caches `node_modules` by
  `package-lock.json` hash under `~/.cache/opencode-ui-design-eval/v2/deps`.
- **Arms:** each arm has its own temporary config directory under
  `<root>/config/<arm>`. It symlinks the live config entries and plugins, links
  all live skills except UI skills, and adds the arm's UI skills from
  `~/src/agent-skills` (`old` uses `5ab711d^`). OpenCode also discovers the
  global `~/.agents/skills`, so the temporary `opencode.jsonc` appends `skill`
  deny rules for every UI skill outside the arm.
- **Session tools:** `plugins/eval-condition.js` removes every
  `opencode_session_*` tool with `ctx.tool.transform` and strips the
  `tools.opencode.session.*` pointer line from the context. The proof row records
  `session_tools_removed`, `session_tools_left`, `pointer_stripped`, and the
  exact UI skills in the system context. A run passes the proof only when the
  UI skill list matches the arm and `session_tools_left` is empty.
- **Concurrency:** `EVAL_AGENTS` agent runs execute in parallel. All checks take
  one `fcntl` lock, so browser checks and Jest checks run one at a time.
- **Cost:** `summarise.py` reports non-cached tokens (`tokens_input +
  tokens_output + tokens_reasoning + tokens_cache_write`) apart from
  `tokens_cache_read`. It also prints an A/A noise-floor report from repeated
  same-arm trials: median and max absolute relative delta of non-cached tokens,
  total tokens, and seconds, plus outcome disagreement rate.

## Tasks

Prompts are in `prompts/<id>.txt`. Each prompt states the user-visible symptom
and uses a cue phrase, not a skill name: review tasks start "Do a design
review."; fix tasks end "Follow modern UI and UX practice."

| ID | Repo | Before | Fix | Mode | Check |
| --- | --- | --- | --- | --- | --- |
| C2 | partner-portal | `a5c29ec` | `60c6549` | fix | Drive failure: status and alert focus, link stays, reopen is focused and prefilled |
| C3 | partner-portal | `db47b82` | `1c2f8a8` | fix | Field error ARIA/role alert and 409 alert in viewport with focus |
| C4 | partner-portal | `4058373` | `f311787` | fix | 390 and 320 px: compact filters, first record near top, filters usable, tap targets, overflow |
| C5 | partner-portal | `afcad53` | `7e15b10` | fix | `--input` and outline button border contrast >= 3:1 in light and dark |
| C6 | partner-portal | `7e15b10` | `8ef99f8` | review | 5 hidden defects in `keys/C6.md`, evidence, read-only, screenshots in `assets/C6/` |
| C7 | pim-ui | `47261482` | `a0497f13` | fix | Store name and platform IDs are separate DOM fields in the selected listing box |
| C9 | pim-ui | `36830569` | `13a699a4` | fix | `role="status"` contains the message and not the Clear filters button |
| C11 | pim-ui | `f2c38326` | `7df7399b` | review | 5 hidden defects in `keys/C11.md`, evidence, read-only |
| C12 | pim-ui | `549aa563` | `7f020a7d` | fix | No "No listing" badge in manual picker, badge stays in shared picker, concise template Guide |

C3 adjustment: `9a71d2a` lacks `VideoField.tsx` because its parent `e3be979`
deleted the file, so the tree does not build. The task uses `db47b82`, the last
building commit before the fix. The check still tests the same error association
and focus behavior.

Review pass rule (fixed before Phase 1): `ok` when recall >= 4 of 5 and
evidenced >= 4 of 5. Weak-answer sensitivity requires recall <= 1.

C7 note: jsdom has no layout, and pim-ui browser tests need Clerk and UAT. The
check accepts any fix that puts the store name and platform IDs in separate
elements; it does not check CSS class names. A CSS-only wrap without separate
elements does not pass.

## Phase 0 result (2026-12-24)

- Sensitivity (`./run.sh sensitivity`, report in
  `~/.cache/opencode-ui-design-eval/v2/sensitivity/report.json`): all 7 fix tasks
  fail on the before tree and pass on the fix tree with no check errors. C6 and
  C11 weak answers score recall 0/5 with evidence 0/5; strong answers score
  recall 5/5 and evidence 5/5; `all_ok=true`.
- Harness smoke (C9, 1 trial, three arms, root `v2/smoke2`): 3 agents ran in
  parallel, `rc=0`, all checks passed, `proof_warnings=0`; system context had
  exactly `none=[]`, `ui-design=[ui-design]`, `old=[3 old skills]`; every session
  removed all 7 `opencode_session_*` tools with none left. Sessions stayed in
  the eval DB and not in the daily DB.
- Phase 1 is blocked on user review of the 9 prompts and checks.

## Phase 1 result (2026-12-24, stamp 20261224-231333)

27 baseline runs, arm `none`, 3 trials per task, 3 agents in parallel. All 27
runs had `rc=0`, `proof_warnings=0`, and the exact empty UI skill list. No run
loaded a UI skill. Raw rows:
`~/.cache/opencode-ui-design-eval/v2/calibrate/`.

| Task | Baseline pass | Keep? | Notes |
| --- | --- | --- | --- |
| C2 Drive failure | 0/3 | keep | Trials focus the alert but not the copy status or reopened input |
| C3 error association | 3/3 | drop | Deterministic ARIA/focus passed all trials |
| C4 phone filters | 1/3 | keep | Trial 1 compact at 390 px but fails 320 px checks; trial 2 passes; trial 3 does not collapse |
| C5 control borders | 2/3 | keep | Trial 3 fixes `--input` but the outline button still has no visible border |
| C6 Returns review | 1/3 | keep | Recall 3, 3, 4; structured and useful signal |
| C7 listing box | 3/3 | drop | Separate DOM fields passed all trials |
| C9 status region | 3/3 | drop | ARIA fix passed all trials |
| C11 Order Management review | 0/3 | keep | Recall 2, 1, 2; strong review signal |
| C12 manual order copy | 3/3 | drop | See check correction below |

Kept for Phase 2: C2, C4, C5, C6, C11 (5 tasks).

A/A noise floor from 27 repeated same-arm pairs: non-cached tokens median
absolute delta 28.1% (max 134.6%), total tokens 26.5% (max 151.6%), seconds
31.8% (max 92.1%); outcome disagreement 6/27 pairs. The noise floor is high,
so only the pre-agreed +3-run gain rule counts.

Check correction after Phase 1: the original C12 hidden test also required
removing "sellable L1 Assortment code" and generic guide rows. Those rows are
not required by the prompt's "remove restated facts" wording. The corrected
test requires removing the manual-only restatement and keeps the accepted code
words. Regrading the same 3 saved runs gives 3/3 pass, so C12 is dropped. The
original rows are kept in `tasks-before-regrade.jsonl`. The C4 check now also
detects a `Dates` disclosure button, not only a `Filters` label; regrading
C4 trial 1 keeps its fail result because the 320 px checks still fail. Full
sensitivity stays `all_ok=true`.

## Phase 2 result (2026-12-24, stamp 20261224-234426)

Command: `EVAL_TASKS=C2,C4,C5,C6,C11 ./run.sh value` (5 tasks x 3 arms x 3
trials = 45 runs). Cue phrases are in the prompts; skill names are not. All 45
runs had `rc=0` and `proof_warnings=0`; system skill lists matched each arm.
Raw rows: `~/.cache/opencode-ui-design-eval/v2/value/`.

| Task | `none` | `ui-design` | `old` | Loaded runs (`ui-design` / `old`) |
| --- | --- | --- | --- | --- |
| C2 Drive failure | 0/3 | 0/3 | 0/3 | 0/3 / 0/3 |
| C4 phone filters | 0/3 | 0/3 | 0/3 | 0/3 / 0/3 |
| C5 control borders | 3/3 | 3/3 | 3/3 | 0/3 / 0/3 |
| C6 Returns review | 1/3 | 1/3 | 1/3 | 1/3 / 1/3 |
| C11 Order Management review | 0/3 | 0/3 | 0/3 | 3/3 / 3/3 |
| **Pass total** | **4/15** | **4/15** | **4/15** | **4/15 / 4/15** |

Review detail (recall/evidenced per trial):
- C6: `none` 3/3, 4/4, 3/3; `ui-design` 4/4, 3/3, 3/3 (loaded trial 2: 3/3);
  `old` 3/3, 4/4, 4/3 (loaded trial 1: 3/3).
- C11: `none` 2/2, 3/3, 2/1; `ui-design` 2/2, 1/1, 0/0 (all loaded); `old`
  2/2, 2/2, 2/2 (all loaded).

Reference reach on loaded runs was good: `ui-design` read `design-review.md`,
`design-principles.md`, `interface-guidelines.md`, and checklist files on C6/C11;
`old` read `checklist-design` checklists and `web-design-guidelines/command.md`.
The guidance was loaded and read, but outcomes did not improve.

Cost medians over 15 runs per arm:
- `none`: non-cached 92,842 tokens, total 926,751, cache read 777,472, 235 s.
- `ui-design`: +11.8% non-cached (103,780), +4.7% total (970,512), 170 s.
- `old`: +3.5% non-cached (96,074), +9.3% total (1,013,108), 207 s.

The second differences are inside the noise floor. A/A report over 45 repeated
pairs: non-cached median absolute delta 26.4% (max 97.4%), total 41.1% (max
153.7%), seconds 33.5% (max 94.0%); outcome disagreement 6/45 pairs. Baseline C4
was 1/3 in calibration and 0/3 in the value run.

Gate check: the pre-agreed gain rule needs at least 3 more passing runs than
baseline (>= 7/15) and no task drop of 2 or more trials. No arm improved over
4/15. On loaded runs the skill did not help: C6 loaded pair failed (3/3) where
the baseline trial passed (4/4); C11 loaded trials dropped to recall 1 and 0 in
two runs against baseline 3 and 2. Cue phrases did not load a skill on any fix
task (0/9 for each skill arm).

Decision candidate: **remove `ui-design`**. No arm met the value gate, loaded
runs showed no outcome gain, and trimming a subset is not supported by any
observed gain. Phase 3 (cue check) is skipped because there is no winner.
Pointers in `~/work/airrlabs/adam/AGENTS.md` and `verify-pim-ui` must change if
the skill is removed.
