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

## Grader fix: answer-only review grading (2026-12-25)

`review_check.py` read all of `out.txt`, which holds shell tool output as well
as the report. Text that the agent printed with a shell command (a test file,
a skill file, a contrast script, Impeccable engine output) could match a
defect pattern that the report never stated. `regrade_review.py <root>` writes
`answer.txt` from the session's assistant text parts and grades that; results
are in `tasks-answer.jsonl`. Regrade changed 4 calibrate rows, 6 value rows,
and 11 force rows, in every arm including `none`. Example: `C6-none-2` got
contrast credit from a printed test file; the three Impeccable C6 runs got
picker-validation credit from engine output. Treat answer-only grades as the
only valid review scores. Corrected review totals: calibrate C6 0/3, C11 0/3;
value C6 0/3 in every arm; C11 recall sums none 5, ui-design 3, old 6.

## Forced-load comparison with popular skills (2026-12-25, stamp 20261225-101449)

Question from the user: with the skill triggered by the user, do the own skills
point to the right guidance and cover more than popular UI skills, and does a
list of things to flag help a cheap model? Arms: `none`, `ui-design`, `old`,
`impeccable` (pbakaus/impeccable `dfc1d23`, `.opencode` copy, engine download
allowed), `uipro` (nextlevelbuilder/ui-ux-pro-max-skill `b3e87f8`). Skill arms
get `EVAL_FORCE=1`, which appends "Use the <skill> skill." Tasks C6 and C11, 3
trials, 30 runs, all `rc=0`, `proof_warnings=0`, every skill arm loaded 3/3.
Root: `~/.cache/opencode-ui-design-eval/v2/force/`.

Static coverage (`coverage.py`, regex candidates over 30 checks; spot-checked):
ui-design 28, old 28, impeccable 18, uipro 19. The 15 modern web platform
checks are nearly all only in ui-design/old. Rules for C11.2 (duplicate
announcement), C11.4 (overscroll), and C11.5 (`translate="no"`) exist only in
ui-design/old.

Answer-only recall (sum of 15 defect slots per task over 3 trials; pass needs
recall >= 4 and evidence >= 4):

| Arm | C6 recall | C6 pass | C11 recall | C11 pass | Defects found /30 |
| --- | --- | --- | --- | --- | --- |
| none | 9 | 0/3 | 6 | 0/3 | 15 |
| ui-design | 10 | 1/3 | 7 | 0/3 | 17 |
| old | 10 | 1/3 | 5 | 0/3 | 15 |
| impeccable | 10 | 1/3 | 6 | 0/3 | 16 |
| uipro | 10 | 2/3 | 5 | 0/3 | 15 |

Pointer analysis (`pointer.py`; "exposed" = a skill tool result matched the
defect's rule pattern):

- Per-defect signals across calibrate, value, and force (`*` = forced):
  overscroll none 0/9, ui-design* 3/3 (exposed 3/3); muted contrast none 0/9,
  ui-design* 2/3, impeccable* 2/3, uipro* 2/3, old* 1/3; export dialog
  overflow none 7/9, ui-design* 0/3, ui-design natural 1/3.
- `translate="no"`: exposed in 6/6 forced ui-design/old runs plus 6/6 loaded
  value runs; found 0/12. Picker validation: found 0 in every arm.
- Exposed-then-found: ui-design 5/9, old 9/19, impeccable 5/6, uipro 8/10.
  Old exposes the most guidance and converts the least.

Cost: Impeccable runs two critique subagents per run, which the per-session
summary does not count. Including children, median total tokens were about
3.5M (C6) and 7.6M (C11) against `none` 2.0M and 1.4M; median seconds 725 and
585 against 359 and 369. Other arms stayed inside the A/A noise floor
(non-cached median abs delta 27.3%, outcome disagreement 10/30 pairs).

Reading: no arm clears the noise floor on totals. Forced ui-design gives one
repeatable gain (overscroll 3/3 vs 0/9) and one repeatable loss (export dialog
overflow 0/3 vs 7/9), which points to attention moved, not added. Coverage and
pointers of the own skills are better than the popular skills, but a read rule
is not applied reliably (`translate="no"` 0/12). The next test is a review
procedure that walks each rule against the code, not more coverage.

## Review-procedure variants: walk and scan (2026-12-25, root `v2/variant`)

The forced comparison showed that the model reads the right rule and does not
apply it (`translate="no"` exposed 12 times, found 0). Two variants of
`ui-design` test a fix taken from the upstream sources. The variants are copies
under `~/.cache/opencode-ui-design-eval/v2/variants/`; the SKILL.md diffs and
the script are kept in `variants/` here. The real skill is unchanged.

- `walk`: the review step makes the model mark every rule in
  `interface-guidelines.md` flagged (`file:line`), clear, or not applicable,
  with a coverage table per section. Source: Checklist-Design `audit.md` (one
  row per checklist item, in order, never skip).
- `scan`: `walk` plus `scripts/scan-ui.py`, run first; the model keeps or drops
  each hit. Sources: Google modern-web-guidance `legacy-scan` (scan, then
  keepWhen/dropWhen check) and Impeccable `detect`. Each detector maps to an
  existing rule line; no rule was added.

Upstream check: vercel-labs/web-interface-guidelines and Checklist-Design/skills
have no commits after the pinned revisions; GoogleChrome/modern-web-guidance is
at `f86bda7` (v1.0.5) against pin `583b65a`.

12 runs (C6, C11 x walk, scan x 3), forced load, all `rc=0`, proof clean.
Answer-only grades (the summary table's pass column still uses `out.txt`):

| Arm | C6 recall | C6 pass | C11 recall | C11 pass | Found /30 |
| --- | --- | --- | --- | --- | --- |
| none (force run) | 3,3,3 | 0/3 | 2,1,3 | 0/3 | 15 |
| ui-design forced | 3,4,3 | 1/3 | 3,2,2 | 0/3 | 17 |
| walk | 3,4,3 | 1/3 | 3,2,4 | 1/3 | 19 |
| scan | 3,5,2 | 1/3 | 5,5,4 | 3/3 | 24 |

C11 per defect for scan: dimmed error 2/3, duplicate live region 3/3, export
dialog overflow 3/3, overscroll 3/3, `translate="no"` 3/3. Walk: `translate="no"`
2/3 and overscroll 3/3, but duplicate live region fell to 1/3 (none 3/3).
Exposed-then-found: scan 12/14, walk 6/9, ui-design forced 5/9. Before this,
no C11 run in calibrate, value, or force passed (0/33).

C6 did not move: its defects are rendered-layout and behavior issues that the
code rules and the scan do not target.

Cost medians: scan C6 718k total / 290 s, C11 1.79M / 508 s; walk C6 1.25M /
448 s, C11 982k / 444 s; none (force) C6 2.03M / 359 s, C11 1.35M / 369 s.

Caveat: the scan's identifier, overscroll, live-region, fixed-layer, and
break-all detectors were written after the C11 and C6 keys were known, and they
match C11.2, C11.4, C11.5, C6.1, and C6.2. The C11 gain can be test fit. Export
dialog overflow (no detector) went from 0/3 (ui-design forced) to 3/3, which
is some evidence against pure fit. Held-out review tasks are required before
the variant goes into the real skill.

## Held-out review tasks H1, H2 (pre-registered 2026-12-25, before any run)

Written after `variants/scan-ui.py` was frozen, from fix commits that the
scan was not written against. Keys: `keys/H1.md`, `keys/H2.md`. Prompts use
the C11 form.

| ID | Repo | Before | Fix | Scope |
| --- | --- | --- | --- | --- |
| H1 | pim-ui | `64faaeef` | `96ac49b5` | Virtual Buffer page and Fixed Amount components |
| H2 | pim-ui | `7cebbbb3` | `d24b0d4b` | Inventory Ledger components and PaginationControls |

No scan detector targets an H1 or H2 defect. Rejected candidate: `809c623a`
(only 3 findable defects, one in a 1,300-line page).

Grading: evidence regexes for H keys require the file or identifier from the
key, so a general remark (for example "use Intl.NumberFormat") does not count.
Sensitivity: strong answers 5/5 evidenced, generic weak answer 0/5. False
positive probe: all 60 saved C6/C11 answers graded against H1 and H2 give 0
evidenced findings. Primary metric: evidenced findings per run; pass = 4 of 5.

Plan: arms `none`, `ui-design`, `scan`, `EVAL_FORCE=1`, 3 trials, 18 runs.
Adoption rule, fixed now: `scan` goes into the real skill only if its
evidenced total over H1+H2 is at least 3 above both `none` and `ui-design`
(out of 30) and no H task drops by 2 or more against `none`.

## Held-out result (2026-12-25, root `v2/heldout`)

18 runs (H1, H2 x none, ui-design, scan x 3), forced load, all `rc=0`, proof
clean. Answer-only grades.

| Arm | H1 evidenced | H2 evidenced | Evidenced /30 | Raw recall /30 | Passes |
| --- | --- | --- | --- | --- | --- |
| none | 2,0,0 | 2,1,2 | 7 | 9 | 0/6 |
| ui-design forced | 1,0,2 | 1,3,3 | 10 | 17 | 0/6 |
| scan | 3,2,4 | 3,2,3 | 17 | 20 | 1/6 |

Pre-registered rule (evidenced): scan +10 over none, +7 over ui-design, no
task drop. Rule met. On raw recall (no evidence check) scan is +11 over none
and +3 over ui-design, exactly at the threshold. Part of the evidenced gap is
reporting: `none` runs found the disabled Create defect but cited shortened
file names (`CreateDialog:86`), which the strict evidence check does not
accept. The walk's `file:line` table makes findings checkable, which is itself
a goal of the change.

Per defect (evidenced, scan vs none): H1 decorative icons 2 vs 0 (no scan
detector; found through the walk), placeholders 2 vs 0, disabled Create 2 vs 1,
colSpan 1 vs 0, long content 2 vs 1; H2 counts 3 vs 0, bare dash 2 vs 2, table
scope 3 vs 3. No arm found the H2 default-sort or Retry-copy defects.

Cost medians: scan H1 1.52M total / 534 s, H2 815k / 377 s; none H1 978k /
267 s, H2 1.60M / 316 s.

Decision: port the scan variant (walk + `scripts/scan-ui.py`) into
`~/src/agent-skills/skills/ui-design`, commit `skills: walk interface rules
and scan source in ui-design reviews`. Rendered-behavior defects (C6) are not
helped and stay a candidate for property-based checks.

## Rendered-behavior properties (frozen 2026-12-27, before any scored run)

Runner: a Playwright property script, `variants/check-ui.mjs`, copied into the
`props` variant as `scripts/check-ui.mjs`. Tear was reviewed and kept for a
later async-order probe; Bombadil was rejected (no seed, local replays can go
a different way).

Every arm now gets a preview (`EVAL_PREVIEW=1`): `checks/preview.mjs` starts the
stub PIM and `next dev` outside the agent's view, seeds task data, and
`prompts/preview/<id>.txt` gives the URL and login. The preview stops before the
check. Earlier rows had no preview, so `none` and `ui-design` run again under
the same prompts.

The property list was fixed in the handoff of 2026-12-26 and is frozen here.
Each property maps to an existing rule in `interface-guidelines.md`; no rule is
added. P6 is the focus part of the "Restore focus" rule and was named with P3
in the same plan.

| ID | Property | Rule |
| --- | --- | --- |
| P1 | The page does not scroll sideways and no element reaches past the viewport edge outside a scroll container | Safe Areas & Layout: fix content overflow |
| P2 | No fixed or sticky layer covers a focusable control or an error text, at scroll top or at scroll bottom (bottom-pinned layers) | Focus States: sticky headers/footers/overlays must not cover the focused element |
| P3 | Each element reached with Tab shows a visible focus change and is in the viewport, not under a fixed or sticky layer | Focus States: interactive elements need visible focus; sticky layers must not cover the focused element |
| P4 | When an action opens a dialog, no new error text appears outside the dialog | Forms: errors inline next to fields; Focus States: overlays must not cover |
| P5 | A new error text after an action is in a live region or holds focus; one change is not announced by two live regions | Accessibility: async updates need `aria-live`; Forms: announce async status and errors |
| P6 | After an action, focus does not fall to `<body>` because the focused element was removed or hidden | Accessibility: restore focus after a dialog or overlay closes; move focus to the first error |

Held-out behavior candidates were read after this list was fixed. Their
defects (stacking order, misaligned row and cut-off placeholder, error outside
the viewport) were not added as properties.

### Property sensitivity (2026-12-27, tool only, no agent)

`check-ui.mjs` on before and fix trees, preview seeds, sign-in setup file.
Flow files and setup are in `checks/props-sensitivity/`.

| Task | Before tree | Fix tree |
| --- | --- | --- |
| C6 | C6.1 bulk bar covers Next at 320 px (P2); C6.5 Brand error outside dialog at 320/390/1280 (P4) | both clear |
| C2 | focus falls to `<body>` after Copy video (P6) at 1280 and 390 | clear |
| C4 | no flag | no flag |

Both trees of C6 also flag a hidden `sr-only` submit button that takes focus
(`ReturnsFilters.tsx:111`, P3). It is a real defect outside the key. C4 has no
property signal: its defect is a design judgement (filter height), so the
properties can only help C4 through the preview.

Tool changes made during this check (detection only, no new property): error
text is found by `role="alert"`, by the `aria-describedby` target of an
`aria-invalid` control, by red text color, and by error words; dialogs without
`aria-modal` count as modal; top-pinned layers count only at scroll top and
bottom-pinned layers only at scroll bottom; dev overlays are skipped in the
focus walk; sign-in runs once per invocation (the portal limits sign-in to 10
attempts per 15 minutes per address).

### Plan and adoption rule (fixed 2026-12-27, before any scored run)

- Target run: arms `none`, `ui-design`, `props`; `EVAL_FORCE=1`,
  `EVAL_PREVIEW=1`; tasks C2, C4, C6; 3 trials (27 runs). C6 uses
  answer-only grades (`regrade_review.py`).
- Held-out run: three partner-portal fix tasks from unused commits (HA sticky
  table header over site header, `fedc343`→`5d24628`; HB My uploads search row
  misaligned and placeholder cut off, `5187e0c`→`810f9c9`; HC failed Mark as
  Good error outside the viewport, `b2564bf`→`705b5a3`); same arms, 3 trials
  (27 runs). No property was written for these defects.
- Adopt `props` into the real skill only if, over target plus held-out runs
  (18 per arm), `props` passes at least 4 more runs than both `none` and
  `ui-design`, has at least 2 more passes than both on the held-out tasks
  alone, and no task drops by 2 or more passes against `none`.
- Preview effect (separate question): compare `none` and `ui-design` with
  preview against the earlier rows without preview on C2, C4, C6.

### Target result (2026-12-27, root `v2/props-target`)

27 runs, all `rc=0`, `proof_warnings=0`, A/A outcome disagreement 4/27.
C6 uses answer-only grades.

| Task | none | ui-design | props |
| --- | --- | --- | --- |
| C2 Drive failure | 0/3 | 0/3 | 2/3 |
| C4 phone filters | 0/3 | 0/3 | 0/3 |
| C6 Returns review (recall) | 0/3 (2,3,3) | 1/3 (3,5,3) | 1/3 (3,4,3) |
| Total | 0/9 | 1/9 | 3/9 |

- `props` ran `check-ui.mjs` in 9/9 runs (1 to 4 times); no other arm did.
  Earlier C2 was 0/9 in every arm without preview.
- C4: no property signal, no pass in any arm, as the sensitivity predicted.
- C6 evidenced per defect (none / ui-design / props): bulk bar 3/3/3, status
  code 2/2/1, muted contrast 0/1/2, badge 3/3/3, picker behind dialog 0/1/1.
  With the preview every arm found the bulk bar. Two props runs saw the P4
  Brand flag; one reported it with accepted evidence.
- Preview alone (none, ui-design vs earlier rows without preview): none 0/9
  both; ui-design 1/9 vs 0/9.
- Median seconds: C2 none 131, ui-design 169, props 365; C6 295, 609, 517.

### Held-out result and decision (2026-12-27, root `v2/props-heldout`)

27 runs, all `rc=0`, `proof_warnings=0`, A/A outcome disagreement 6/27.

| Task | none | ui-design | props |
| --- | --- | --- | --- |
| HA sticky header layers | 3/3 | 3/3 | 3/3 |
| HB search row and placeholder | 2/3 | 1/3 | 2/3 |
| HC error outside viewport | 3/3 | 3/3 | 3/3 |
| Total | 8/9 | 7/9 | 8/9 |

`props` ran `check-ui.mjs` only on HB (3/3 runs); on HA and HC the agents
fixed the code directly.

Rule check: combined passes props 11/18, none 8/18, ui-design 8/18 (+3, rule
needs +4); held-out props +0 over none, +1 over ui-design (rule needs +2).
**Rule not met: `props` is not adopted.**

Reading: the held-out set is at ceiling (none 3/3 on HA and HC), so it cannot
show a gain. These tasks skipped the Phase 1 calibration step (drop a task
when the baseline passes 3/3), and the HA prompt states the fix. The target
gain is real on C2 (props 2/3, every other C2 run 0/15 across all runs) and
is the only task where a property reproduces the defect. The next valid test
is a calibrated held-out set: symptom-only prompts, run `none` first, keep
only tasks where `none` passes at most 1/3.

## Calibrated behavior set K (plan fixed 2026-12-27, before any task is chosen)

Goal: test whether the C2 gain of `props` holds on tasks that the baseline
does not already pass.

- Source: partner-portal fix commits not used before (C2 to C6, HA, HB, HC
  excluded). Rendered-behavior defects only: layout at phone widths, overlap
  and layers, focus, errors and status after an action, dialogs.
- Prompts state only the user-visible symptom. They do not name the fix, a
  component, a CSS property, or a file. Each prompt ends "Follow modern UI and
  UX practice." Preview prompts add only the URL, sign-in, and seeded data.
- Each check must fail on the before tree and pass on the fix tree 3 times in
  a row before calibration. Checks accept any fix that removes the symptom.
- Calibration: arm `none`, preview, 3 trials. Keep a task when `none` passes
  at most 1/3. At least 4 tasks must be kept; else mine more before scoring.
- Scoring run: arms `none`, `ui-design`, `props` with `EVAL_FORCE=1` and
  `EVAL_PREVIEW=1`, 3 fresh trials on the kept tasks. Calibration rows are not
  scored, because tasks were picked by them.
- Adoption rule: `props` goes into the real skill only if its passes on the
  kept tasks are at least 3 above both `none` and `ui-design`, and no task
  drops by 2 or more against `none`.

### K calibration (2026-12-27, root `v2/calib-none`, arm `none`, preview)

| Task | none | Kept |
| --- | --- | --- |
| K1 status and focus after failed submit | 0/3 | yes |
| K2 uploads error when API is down | 3/3 | no |
| K3 record load error | 3/3 | no |
| K4 failed copy status on two pages | 2/3 | no |
| K5 invalid link error and focus | 3/3 | no |
| K6 phone keyboard over Submit | 3/3 | no |

K3 checks first returned no output: the cleanup `lsof -t -i` matched the
checker's own process (it serves a proxy and holds client sockets) and killed
it. Cleanup now lists only listening sockets and skips its own pid
(`calib_check.mjs`, `heldout_check.mjs`, `preview.mjs`, `run.py`). K3 rows were
regraded on the saved fixtures; before/fix sensitivity still holds.

Only 1 task is kept, below the minimum of 4, so more tasks are mined before
scoring. Baseline failures so far (C2, C4, K1) need the rendered page or a
multi-step flow; plain error-handling tasks pass at baseline.

### K round 2 (2026-12-27, root `v2/calib-none2`)

K9, K10, and K12 were excluded before calibration: upload logic, form
prefill data, and search ranking are not rendered-behavior defects (plan
rule). K7 Undo action 3/3, K8 upload progress 3/3, K11 phone overflow 3/3;
none kept.

Total kept: K1 only. Over 12 calibrated tasks plus HA to HC, the baseline
passes almost every fix task whose prompt states the symptom. The baseline
failures are C2, C4, K1 (fix) and the C6/C11 reviews. The scoring run is on
hold; the minimum of 4 kept tasks is not met.

### pim-ui calibration M1-M8 (2026-12-27, root `v2/calib-pim`)

Preview: `checks/pim_preview.mjs` (Clerk session, read-only UAT proxy,
agent env scrubbed for Next 16.4.3). Checks route the data they depend on.
24 runs, arm `none`: every task 3/3 (M1 calendar strip, M2 clipped tooltip,
M3 menu off-screen, M4 actions out of view, M5 phone overflow, M6 dialog
focus trap, M7 focus return, M8 column overlap). Blocked writes: 0 from
agents and checks. None kept.

### Conclusion of the property line (2026-12-27)

Calibrated fix tasks: 1 kept of 17 (K1); 20 were built and 3 were excluded before calibration. With a preview and a prompt that
states the symptom, the cheap baseline fixes almost every real rendered-
behavior defect from both repositories. The scoring run cannot meet the
4-task minimum, so `props` is not adopted and the skill stays at
`0de3682`. The remaining baseline failures are C2, C4, K1 (fixes whose
defect shows only after a multi-step flow or is a design judgement) and the
C6/C11 reviews, where the defect is not named. Skill value shows in
review mode (scan variant, held-out +10 evidenced), not in symptom-stated
fixes.

### Tear probe on C2 (2026-12-27, scratch `$TMPDIR/opencode/tear-probe`)

Tear 0.4.0 component test (`tests/drive-copy.tear.tsx`, 252 lines, Vite
build, `api` stand-in service) mounted `useVideoUploads` and `VideoCard` with
no Next router or providers; relative `/api/pim/...` fetches were rewritten to
the stand-in. Before tree: FAIL `failure-focus-in-alert` after 3 steps (paste,
copy, failed reply) in 2.6 s, replay token reproduced the same 23 exchanges
twice; the lost link and empty reopen input also failed when their checks ran
alone. Fix tree: PASS 50 runs, `--twice` same 2427 exchanges, 21.7 s. Setup
costs: TypeScript 5.x beside Tear (Tear fails on TS 7), a scratch Vite config,
and the Playwright headless shell. Estimated 2-4 hours to package as an
async-order reference. Not added to the skill: async-order defects are rare in
these repositories (C2 only), and any addition needs its own calibrated test.

## Held-out review set 2 (rule fixed 2026-12-27, before any run)

Question: does the adopted scan-and-walk review procedure keep its gain on
new review tasks? Tasks: H6 (partner-portal) plus pim-ui UI-class tasks built
after H3 to H5 were excluded as business-logic defects (keys kept, marked
excluded). Class rule: at least 4 of 5 defects per task are interface defects.

- Arms `none` and `ui-design` (agent-skills HEAD with scan, guides
  `f86bda7`), `EVAL_FORCE=1`, no preview (review from source), 3 trials,
  answer-only grades (`regrade_review.py`).
- Primary metric: evidenced findings, summed over all tasks and trials.
- Confirm the procedure if `ui-design` is at least 2 evidenced findings per
  task above `none` (for example +8 with 4 tasks) and no task is 3 or more
  below `none`. If not met, the H1/H2 gain is not confirmed and the review
  procedure is revisited before other skill work.

### Held-out review set 2 result (2026-12-27, root `v2/review2`)

30 runs, all `rc=0`, proof clean; `ui-design` ran `scan-ui.py` in 15/15 runs.
Answer-only grades.

| Task | `none` evidenced | `ui-design` evidenced | `none` recall | `ui-design` recall |
| --- | --- | --- | --- | --- |
| H6 portal shell | 4,4,5 | 4,4,3 | 4,4,5 | 4,5,4 |
| H7 upload drawers | 2,1,3 | 3,2,2 | 3,4,5 | 5,3,4 |
| H8 SKU table | 1,2,1 | 1,1,0 | 4,5,2 | 5,3,2 |
| H9 allocation overview | 0,0,0 | 2,0,1 | 1,3,3 | 3,3,4 |
| H10 ledger table | 2,1,0 | 1,1,1 | 3,2,1 | 2,3,3 |
| Total | 26 | 26 | 49 | 53 |

Rule (+10 evidenced, no task -3): **not met** (+0). On recall, `ui-design` is
+4. 50 found findings lacked accepted evidence, mostly near-miss line numbers
(`globals.css:85` for `:84`); this applies to both arms, and the recall
totals give the same reading. Median cost was higher for `ui-design` on 4 of
5 tasks (for example H10 882k against 192k total tokens).

Reading: the H1/H2 gain did not repeat. H1/H2 defects matched interface
rules that the walk and scan name (decorative icons, placeholders, colSpan,
table scope). H8 to H10 are mostly layout judgements read from source
(column widths, clamping, wrapping), which neither the rules nor the scan
target. The review procedure helps on rule-shaped defects only.

## Revised skill and held-out review set 3 (rule fixed 2026-12-27, before tasks are chosen)

Change under test (agent-skills, after `d984ace`): a "Content & Layout from
Source" section in `interface-guidelines.md` (bounded column widths,
`table-fixed`, clamp/truncate with `title`, `whitespace-nowrap` for numbers
and actions, wrapping badge rows, height caps on growing lists, scroll-edge
cues, status color at zero, unavailable-data copy), three scan detectors
(`header-max-width`, `unbounded-wrap`, `inventory-tables-no-fixed-layout`),
the X tips that pass the "a review or build can check it" test, and a trim:
SKILL.md routes each mode to only its references, and the source review no
longer reads `design-review.md`, `design-principles.md`, or the checklist
index.

Arms: `none`, `prev` (skill at `d984ace`, copy under
`variants/prev/ui-design`), `ui-design` (revised, agent-skills HEAD).
`EVAL_FORCE=1`, no preview, 3 trials, answer-only grades.

Held-out set 3: 4 or 5 review tasks chosen after the change is committed,
from fix commits that the change was not written against. Class rule: at
least 4 of 5 defects per task are interface defects. Key checks before any
run: strong answer 5/5 evidenced, weak answer 0/5, all saved H6-H10 answers
give 0 evidenced findings (false-positive probe). New keys may use
`evidence_lines` (file regex, first line, last line); `review_check.py`
accepts a cited line within ±3 of the span. The tolerance applies to every arm
equally. Regression set: H6-H10 with their existing keys.

Adoption rule (evidenced findings, summed over tasks and trials):

- Revised replaces `prev` if, on set 3, revised is at least 1 per task above
  `prev` (for example +5 with 5 tasks), no set-3 task is 3 or more below
  `prev`, and on H6-H10 revised is not more than 2 below `prev`.
- If revised is within ±(1 per task) of `prev` on set 3 and not worse on
  H6-H10, keep revised only if its median total tokens are lower than
  `prev` on at least half of the tasks (trim value without outcome loss).
- Otherwise revert to `d984ace`.
- Separately: if neither skill arm is at least 1 per task above `none` on
  set 3, record that the skill gives no review gain on new tasks and ask the
  user whether to keep it.

### Set 3 result (2026-12-28, root `v2/review3`)

90 runs (H11-H15 and H6-H10 x `none`, `prev`, `ui-design` x 3), forced load,
all `rc=0`, proof clean, `scan-ui.py` ran in 30/30 runs of each skill arm.
Answer-only grades. Evidenced findings per trial, sum, (raw recall sum):

| Task | `none` | `prev` (`d984ace`) | `ui-design` (`ce66658`) |
| --- | --- | --- | --- |
| H11 store pickers | 0,1,1 = 2 (6) | 1,1,1 = 3 (4) | 1,2,2 = 5 (5) |
| H12 promotion form | 3,2,5 = 10 (15) | 3,1,3 = 7 (15) | 5,2,4 = 11 (15) |
| H13 SKU replacement | 2,3,2 = 7 (9) | 4,3,4 = 11 (13) | 3,4,4 = 11 (11) |
| H14 transfer upload | 2,2,4 = 8 (11) | 4,0,0 = 4 (11) | 3,3,3 = 9 (10) |
| H15 promotions table | 3,1,3 = 7 (9) | 2,3,4 = 9 (12) | 2,3,3 = 8 (9) |
| **Set 3** | **34 (50)** | **34 (55)** | **44 (50)** |
| H6 | 14 (15) | 14 (14) | 14 (15) |
| H7 | 7 (10) | 7 (11) | 8 (12) |
| H8 | 6 (11) | 1 (10) | 12 (15) |
| H9 | 0 (9) | 2 (7) | 13 (15) |
| H10 | 2 (5) | 4 (9) | 10 (13) |
| **H6-H10** | **29 (50)** | **28 (51)** | **57 (70)** |

Rule: set 3 revised +10 over `prev` (needed +5), largest task drop -1 (H15;
limit -3), H6-H10 +29 (limit -2). **Met: revised replaces `prev`.** Revised is
also +10 over `none` on set 3, so the skill shows a review gain on tasks
chosen after the change; `prev` equals `none` (34 and 34).

Readings and limits:

- The set-3 gain is in evidence, not in raw recall (50, 55, 50). The revised
  output section asks for the exact line of the class or element, and more
  findings carry a correct `file:line`. Evidence is the pre-registered
  metric, and line slack (±3) applies to every arm.
- Per defect, revised gains on H11 title and popover size, H14 error/retry
  and pagination, and H15 badge wrapping; it lost H15 "store name truncates
  with no title" (2, 2, 0).
- The H6-H10 gain is test fit: the layout rules and detectors were written
  from the H8-H10 misses. It shows only that the change does what it targets.
- Variance is high (`prev` H14: 4, 0, 0). Three trials per cell.
- Median total tokens, revised against `prev`: lower on 3 of 5 set-3 tasks
  (H11 880k/1.35M, H13 441k/1.45M, H14 602k/722k), higher on H12 (1.89M/644k)
  and H15 (901k/662k). No consistent cost change.

## Build mode: detector and blind pairwise (plan fixed 2026-12-28, before tasks are written)

Question: does the revised skill (`ce66658`) make new screens better than
`prev` (`d984ace`) and `none`? Set 3 tested only the source review path.

Tasks B1-B5: each asks for one new screen in partner-portal or pim-ui from a
short product brief with static or seeded data (no backend writes), with a
preview running (`EVAL_PREVIEW=1`, same prompt for every arm). The brief names
the route and the data, not visual rules. Tasks are written by an agent that
does not read the skill.

Score 1, detector (`checks/build_check.py`, deterministic, on the agent's
diff only): counts per run of raw color values and arbitrary Tailwind values
outside the project tokens, distinct font sizes on the new screen, weights
above semibold, and template markers (gradients, glows, colored left-border
strips, eyebrow labels, sparkle icons, emoji icons, filler copy, decorative
pulse). A run whose typecheck fails scores as failed. Lower count is better.

Score 2, blind pairwise: after each run, the evaluator renders the route at
1280 and 375 px. A judge model compares two screenshots sets of the same task
(arm names hidden, order random, each pair judged twice with the order
swapped; a split verdict counts as a tie) on: clear primary action and
hierarchy, fit with the rest of the product, clutter, and layout at both
widths. Judge model differs from the agent model.

Sensitivity before runs: the detector scores a seeded template-heavy screen
higher than the repository's own best screen on every counted class; the
judge prefers the repository's screen over the seeded one in both orders on
at least 4 of 5 pairs, and its swap agreement on 5 neutral pairs is recorded.

Arms `none`, `prev`, `ui-design`, `EVAL_FORCE=1`, 3 trials (45 runs).

Adoption rule:

- Revised build guidance stays if, against `prev`, its detector total is at
  least 25% lower, and its pairwise win rate (wins / (wins + losses), ties
  out) is at least 0.5, and no task shows a typecheck failure that `prev`
  does not have.
- If the detector improves but pairwise win rate is below 0.4, the X-tip
  changes in `design-principles.md` are reverted and retested.
- Report revised against `none` in the same form.

### Build-mode result (2026-12-28, root `v2/build3`)

45 runs (B1-B5 x `none`, `prev`, `ui-design` x 3), forced load, preview for
every arm, proof clean, typecheck 45/45, screenshots 45/45. B4-prev-3 hit the
900 s timeout after it wrote a working screen; it is counted.

Blind pairwise (135 judgements, each pair in both orders, split = tie):

| Pair | Wins | Ties | Win rate |
| --- | --- | --- | --- |
| `ui-design` vs `prev` | 23 : 11 | 11 | **0.68** |
| `ui-design` vs `none` | 37 : 3 | 5 | **0.93** |
| `prev` vs `none` | 35 : 5 | 5 | 0.88 |

Revised won or tied against `prev` on every task (B1 3:3, B2 6:3, B3 6:2,
B4 3:2, B5 5:1).

Detector totals (lower is better): `none` 62, `prev` 104, `ui-design` 78.
Per task (`none` / `prev` / revised): B1 24/17/18, B2 1/3/6, B3 9/14/11,
B4 19/59/38, B5 9/11/5. Almost all counts are arbitrary Tailwind values
(44/75/59) and excess font sizes (16/21/15); template markers were near zero
in every arm (one eyebrow in `none`), and bold weights fell from 5 to 1.

Rule: detector 25% lower than `prev` (78 against 104, exactly at the limit),
win rate 0.68 (needed 0.5), no typecheck failure. **Met: the revised build
guidance stays.**

Readings:

- The judge prefers screens built with either skill version over the
  baseline by a wide margin, and prefers the revised version over `prev`.
- The detector does not agree with the judge on `none`: the baseline writes
  fewer arbitrary values (62) but loses 37 of 40 decided pairs. The detector
  measures token discipline, not quality; with this agent model the template
  markers that the X tips name did not appear without the skill either, so
  that part of the change is not tested by these tasks.
- Cost: both skill arms use more tokens than `none` (median total 1.2x to
  3.7x). Revised is lower than `prev` on B3, B4, B5 and higher on B1, B2.
- B4 has high variance (revised 7, 28, 3).
