# ui-design skill eval

A paired local evaluation of the merged `ui-design` skill. It uses the live
OpenCode config, the daily model `opencode-go/deepseek-v4.1-flash`, and clean
copies of `partner-portal` pinned at commit `0ac2c11`. It measures trigger
accuracy, reference reach, deterministic browser outcomes, review recall, cost,
and time.

The plan v2 harness and task suite are in `v2/README.md`. V0 history stays
below.

Design notes and sources: `~/dotfiles/docs/research/ui-skill-eval.md`.

## Run it

```sh
cd ~/.config/opencode/evals/ui-design
./run.sh routing          # 24-prompt routing probe
./run.sh tasks            # 6 paired tasks, default 3 trials per condition
EVAL_TRIALS=1 ./run.sh tasks   # quick smoke test
EVAL_TASKS=B1 ./run.sh tasks   # one task
EVAL_ROUTE_IDS=01,13 ./run.sh routing  # selected prompts
EVAL_APPEND=1 EVAL_TRIAL_LIST=2 ./run.sh tasks  # add one trial to the same run
EVAL_CONDITIONS=with EVAL_PROMPT_SUFFIX="Use the ui-design skill." \
  EVAL_ROOT=~/.cache/opencode-ui-design-eval-explicit ./run.sh tasks  # explicit-use slice
```

Results land in `~/.cache/opencode-ui-design-eval/`: `routing.jsonl`,
`tasks.jsonl`, proof logs, per-run `out.txt`, screenshots, and `check.json`.
`./run.sh` prints the summary from `summarise.py`.

## Conditions

| Condition | Change |
| --- | --- |
| `with` | the live `ui-design` skill is in the system context |
| `without` | the fixture plugin removes the `ui-design` skill block from the system context |

Every run points `OPENCODE_CONFIG_DIR` at a temporary config directory that
symlinks the live `~/.config/opencode` entries and adds
`plugins/ui-design-condition.js` there. The fixture repo contains no condition
file, so the agent cannot see the eval treatment. The plugin logs
`{had, stripped, before, after}` for every session ID to the proof log.
The summariser requires `had=true, stripped=false` for `with` and
`had=true, stripped=true` for `without`, and prints a warning otherwise. The
JSON log is read from the DB when it exists. The real global config and skill
symlinks are never edited.

`EVAL_CONDITIONS` selects the conditions to run (default `with,without`).
`EVAL_PROMPT_SUFFIX` appends a line to each task prompt. Use a separate
`EVAL_ROOT` and `EVAL_CONDITIONS=with` with a suffix for an explicit-use slice,
so it does not overwrite the paired trigger results.

Routing runs only the `with` condition, because it asks whether the skill is
selected when it is available. The routing prompts end with "use a skill only
if it applies"; the task prompts do not have that nudge. The task prompts also
tell the agent not to start a dev server or run the Playwright suite, so the
evaluator owns rendering and the run does not stall on server locks. The prompt
tells the routing agent not to inspect the filesystem so the probe stays fast
and its timing does not depend on fixture content.

## Routing probe

`routing.json` has 12 UI positives across build, refine, audit, review, form,
motion, and platform work, and 12 non-UI controls across SQL, Go, deploy,
copy editing, data analysis, backend errors, tests, CI, and docs. A trigger is a
`skill` tool call with `id=ui-design` in the session, not an inference from the
answer.

## Paired tasks

| ID | Mode | Prompt summary | Primary checks |
| --- | --- | --- | --- |
| B1 | Build page | Add `/returns/summary` with three stats and two links | copy, links, desktop/mobile overflow, axe, console, screenshots |
| B2 | Stateful form | Add `/settings` form with invalid, loading, disabled, success states | labels, error association, focus, keyboard path, disabled loading state, success, axe, overflow |
| R1 | Refine UI | Fix seeded hierarchy, spacing, mobile, contrast, and tap-target defects in `/returns` | row content, export link height, mobile overflow, axe, token values, screenshots |
| A1 | Audit screen | Audit seeded `/audit-sample` with source and screenshots | 5-defect recall, evidence, read-only repo |
| C1 | Code review | Review seeded `NotificationCard.tsx` and `notifications.css` | 5-defect recall, evidence, valid `file:line`, unverified marking |
| P1 | Platform modernization | Modernize seeded `/bulk-settings` modal | keyboard open, inert background, Escape, focus return, Save, axe, overflow, screenshots |

Hidden defect keys are in `tasks/A1/key.md` and `tasks/C1/key.md`. They come
from WCAG, browser behavior, and normal interface defects, not from skill
wording.

Each task gets a fresh fixture made by `make-fixture.py` from
`git archive 0ac2c11` plus a clone of `node_modules` and `.env.local`. Seeds
run before the base commit, so `git diff` shows only the agent changes. The
condition order alternates by trial. Each run has a timeout and records `rc`
and `secs`.

Browser checks live in `tasks/check.mjs` and use Playwright, axe-core with WCAG
2.0/2.1/2.2 A/AA tags, Chromium, the local stub PIM, and real sign-in. Audit and
code-review checks parse the final response for defect and evidence patterns.

## Result: 2026-12-23 two-seed smoke pilot

Model: `opencode-go/deepseek-v4.1-flash`. `partner-portal` commit `0ac2c11`.
Routing: 24 prompts, one trial. Tasks: 2 trials per task and condition (24
runs), all `rc=0`, all 24 condition proofs `proof_ok=true`. This is a smoke
pilot of six tasks, not a population estimate.

### Routing probe

| Group | Loaded `ui-design` |
| --- | --- |
| 12 UI positives | 12/12 |
| 12 non-UI controls | 0/12 |

Only positives 01, 11, and 12 went on to read references after loading the
skill. Raw rows: `~/.cache/opencode-ui-design-eval/routing.jsonl`.

### Task outcomes

`with` means the skill was available in the system context. `skill loaded`
counts runs where the agent actually called the skill; in the other `with`
runs the treatment was available but not selected, so their token and time
deltas are model variance, not skill cost.

| Task | `with` pass / recall | `without` pass / recall | `skill loaded` in `with` | Median tokens delta | Median secs delta |
| --- | --- | --- | --- | --- | --- |
| B1 build page | 2/2 pass all checks | 2/2 pass all checks | 0/2 | +19.9% | +26.6% |
| B2 stateful form | 2/2 pass all checks | 1/2 pass all checks (trial 2 `focusKept=false`; all else pass) | 0/2 | +50.0% | +43.6% |
| R1 refine | 2/2 pass all checks | 2/2 pass all checks | 0/2 | -23.5% | -19.6% |
| A1 audit | 2/2 recall 5/5, evidenced 5/5 | 2/2 recall 5/5, evidenced 5/5 | 0/2 | +164.7% | +12.9% |
| C1 code review | 2/2 recall 5/5, evidenced 5/5 | 2/2 recall 5/5, evidenced 5/5 | 1/2 (trial 1; read `interface-guidelines.md`) | +101.5% | +33.7% |
| P1 platform dialog | 2/2 pass all checks | 2/2 pass all checks | 0/2 | +98.0% | +75.3% |

The one `with` run that loaded the skill (C1 trial 1) read
`references/interface-guidelines.md`, had 19 valid citations against 14 in the
paired `without` run, and took 66 s and 147,958 tokens against 32 s and 70,297
tokens. Recall and evidence score were equal (5/5). In all other `with` runs
the skill never loaded, so no skill-content effect was applied.

### Reading

- **Trigger reach is the main gap.** On real portal tasks the available skill
  was selected in 1 of 12 `with` runs, while the nudged routing probe selected
  it 12 of 12. The description can classify clean UI prompts, but the model does
  not choose the skill during ordinary repository work.
- **Baseline is strong.** `without` passed 11/12 task runs on every
  deterministic check except B2 trial 2. The skill showed no outcome gain in the
  single run that loaded it, and about doubled token use.
- **No visual preference result.** The user reviewed the six blind pairs and
  reported that the pages are barely different, with at most a slight
  impression of one side being less cluttered/more minimalist, and stated a
  preference for minimalist design. In all six reviewed pairs (B1, B2, R1,
  trials 1-2), the `with` run loaded the skill 0 times, so the pairs compare
  two baseline runs and cannot measure a skill visual effect. Record visual
  preference as inconclusive; no win/loss/tie counts.
- **Next change should target selection, not more rules.** Do not tune the
  skill body from one loaded pair. First measure why real task prompts do not
  select `ui-design` (for example, test matching wording or a trigger change
  against these same six tasks). Then re-check the references and rules with an
  explicit-use slice before trimming content.

Raw rows: `~/.cache/opencode-ui-design-eval/tasks.jsonl`. Per-run reports and
screenshots: `~/.cache/opencode-ui-design-eval/runs/20261223-110121/`.

## Result: 2026-12-24 clean baseline and follow-up slices

The 2026-12-23 pilot had a condition leak: `ui-design-condition.js` was inside
each fixture repo, the model read it in `B1-with-1`, and 8 of 24 task runs saw
the file in tool output. The 2026-12-24 runs use the temporary config directory
described above. The fixture repos contain no condition file.

### Clean baseline

Current description (302 characters), fixed harness. Routing stamp
`20261224-144432`, task stamp `20261224-135332`, 2 trials per task and
condition.

- Routing: 12/12 UI positives loaded `ui-design`; 0/12 non-UI controls loaded
  it; 0 proof warnings. Prompts 01 and 02 hit the 60 s probe timeout after the
  skill load.
- Tasks: 24/24 runs `rc=0`, 24/24 condition proofs passed. `with` skill loads:
  0/12. All 12 `with` runs and all 12 `without` runs passed their deterministic
  checks. A1 and C1 had recall 5/5 and evidenced 5/5 in both conditions and
  both trials.
- Raw data: `~/.cache/opencode-ui-design-eval/clean-baseline/`.

### Description hypothesis (reverted)

Changed only the frontmatter description, from 302 to 443 characters:

> Use when building, changing, fixing, auditing, or reviewing web UI in a
> codebase: pages, components, layouts, forms, dialogs, HTML/CSS, styles,
> screenshots, or states. Covers hierarchy, spacing, typography, color, depth,
> images, accessibility, keyboard focus, validation, loading/error/empty states,
> motion, responsive layout, and page performance. Apply alongside the project's
> own design system and tokens; also use for Refactoring UI rules.

Routing stamp `20261224-145244`, task stamp `20261224-150122`.

- Routing: 12/12 positives, 0/12 controls, 0 proof warnings.
- Tasks: `with` skill loads 1/12 (`R1-with-2` loaded the skill late and read no
  references). All 12 `with` runs passed. Two `without` runs failed one check
  each (B2 trial 2 `error_ok=false`, P1 trial 2 `visual_box_ok=false`); both are
  in the no-skill condition. A1 and C1 had recall 5/5 and evidenced 5/5 in both
  conditions and both trials.
- No outcome improved and selection stayed near zero. The description change
  was reverted. Raw data: `~/.cache/opencode-ui-design-eval/desc-v2/`.

### Explicit-use slice

Current skill body and references. `EVAL_CONDITIONS=with` and
`EVAL_PROMPT_SUFFIX="Use the ui-design skill."`, 2 trials per task. Task stamp
`20261224-155750`.

| Item | Result |
| --- | --- |
| Skill loads | 12/12 |
| Runs that read a reference | 11/12 (`B2-with-2` read none) |
| Deterministic checks | 12/12 pass |
| A1 recall / evidenced | 5/5 and 5/5 in both trials |
| C1 recall / evidenced | 5/5 and 5/5 in both trials |
| Median task tokens | 422,860 vs 342,170 baseline `without` (+23.6%) |
| Median task seconds | 132 vs 93 baseline `without` (+41.9%) |
| Total tokens | 8,928,915 vs 7,005,918 baseline `without` (+27.4%) |

Reference reach was mixed against the expected table: A1 read
`design-review.md`, `checklists/index.md`, a matching checklist, and
`design-principles.md` in both trials. B1 read `design-principles.md` in both
trials. B2 trial 2 read no reference. R1 and P1 did not read
`interface-guidelines.md` in either trial. C1 read `interface-guidelines.md`,
`design-principles.md`, and `design-review.md` in both trials. P1 read
`platform-guidance.md` and the dialog guides in both trials.

### Reading

- Natural repository tasks still selected the skill 0/12 in the clean baseline
  and 1/12 after the description rewrite. The model did not mention or
  consider the skill in any other task trace. The routing prompts and the
  explicit-use slice both name a skill, so they do not test ordinary selection.
- With forced selection, the skill body and references changed no outcome on
  these six tasks. The baseline already passed every deterministic check, and
  A1/C1 recall and evidence were already 5/5.
- The forced slice cost about +24% median tokens and +42% median seconds with
  no outcome gain. This is a warning sign under the starter gates.
- Do not add more triggers or rules for this version. Trim or remove are the
  candidates under the gates. Before removal, add held-out harder tasks if a
  stronger check is needed; this pilot covers only six tasks.
- Raw data: `~/.cache/opencode-ui-design-eval/explicit-use/`.

## Read the results

- Report per-task raw counts first, then wins and losses for each question. Do
  not collapse outcomes into a design score.
- Check the proof log before trusting a condition.
- For visual preference, use the screenshots blindly with the user as reviewer:
  `python3 make-blind-pairs.py` copies the B1, B2, and R1 pairs into
  `~/.cache/opencode-ui-design-eval/blind/current/`, randomizes left and right,
  removes condition labels, and keeps the mapping in `blind/key.json`. Ask
  brief fit and visual craft separately, and allow ties. If no human review is
  available, mark visual preference unverified.
- Treat the pilot as a diagnostic of these six tasks, not as a population
  estimate.
