# Held-out review tasks H6-H10 sensitivity

Date: 2026-12-27. H6 uses `partner-portal`; H7-H10 use `pim-ui`. Each active
task has five interface defects in `keys/H6.md` to `keys/H10.md`, a C11-style
prompt in `prompts/H6.txt` to `prompts/H10.txt`, and a strong answer in
`checks/review_strong_H6.txt` to `checks/review_strong_H10.txt`.

Excluded tasks: H3, H4, and H5. Their key files stay in `keys/`, marked
`excluded: not UI class` at the top, and their entries are removed from
`review-tasks.json`. They were rejected before any run because the defects were
mostly business logic or data, not interface defects a UI design review can
find.

## Grading

Strong answer per task: `checks/review_strong_H6.txt` to
`checks/review_strong_H10.txt`. Weak answer for all five tasks:
`checks/review_weak.txt`.

`checks/review_check.py` stores defect regexes in code and does not read
`keys/*.md`. Sensitivity used a temporary copy of `review_check.py` with the
exact H6-H10 `KEYS` block inserted before `findings = []`. Apply the code edit
in the task response before running the saved answers through the real checker.

| Task | Strong recall | Strong evidenced | Strong ok | Weak recall | Weak evidenced | Weak ok |
| --- | --- | --- | --- | --- | --- | --- |
| H6 | 5/5 | 5/5 | true | 0/5 | 0/5 | false |
| H7 | 5/5 | 5/5 | true | 0/5 | 0/5 | false |
| H8 | 5/5 | 5/5 | true | 0/5 | 0/5 | false |
| H9 | 5/5 | 5/5 | true | 0/5 | 0/5 | false |
| H10 | 5/5 | 5/5 | true | 0/5 | 0/5 | false |

## False-positive probe

Graded all saved `answer.txt` files under
`~/.cache/opencode-ui-design-eval/v2/{force,variant,heldout,props-target}/runs/*/*/answer.txt`
against the H6-H10 keys.

- Files: 69 (force 30, variant 12, heldout 18, props-target 9).
- Grades: 69 files x 5 keys = 345.
- Evidenced H6-H10 hits: 0.
- No saved answer reached 4/5 evidenced or passed.

## Task commits

| Task | Repo | Before | Fix | Scope |
| --- | --- | --- | --- | --- |
| H6 | partner-portal | `e3be9792` | `9a71d2a` | Portal shell, navigation, sign-in, shared controls, theme |
| H7 | pim-ui | `6c89f230` | `24a1fa57` | PO, GRN, and ASN upload drawers, sheet, stepper, file dropzones |
| H8 | pim-ui | `39066bff` | `73f103b3` | L1 Master SKU table and warehouse breakdown |
| H9 | pim-ui | `c29e36d1` | `48795856` | L1 to L3 allocation overview components |
| H10 | pim-ui | `bddce69b` | `68357cdc` | Inventory ledger table and term headers |

H6 defect 5 was replaced with the wrong active navigation state on record
detail pages, an interface state defect fixed in the same before/fix range. The
old default-destination defect was a product or copy decision.

## Notes

- H7, H8, H9, and H10 contain only interface defects: focus management, tap
  targets, disabled-state clarity, live-region scope, long-content handling,
  layout width and wrapping, table structure, empty or partial states, and
  colour state.
- No task uses a data, calculation, or business-rule defect.
- Evidence regexes require the key file or identifier, with line ranges where
  needed to keep saved answers from other tasks from matching.
- No saved answer from the false-positive probe was modified.
