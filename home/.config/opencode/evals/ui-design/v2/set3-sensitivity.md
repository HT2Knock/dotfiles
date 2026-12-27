# Held-out review tasks H11-H15 sensitivity

Date: 2026-12-27. H11-H15 use `pim-ui`. Each task has five interface defects
in `keys/H11.md` to `keys/H15.md`, a C11-style prompt in `prompts/H11.txt`
to `prompts/H15.txt`, and a strong answer in `checks/review_strong_H11.txt`
to `checks/review_strong_H15.txt`.

`checks/review_keys_set3.py` holds the H11-H15 keys and is imported beside
`review_keys_set2.py` in `checks/review_check.py`. Each key finding has
`patterns` and `evidence` identifiers, with before-tree line spans in
`evidence_lines` that accept a cited line within ±3. No agent eval was run
for this sensitivity check.

## Grading

Strong answer per task: `checks/review_strong_H11.txt` to
`checks/review_strong_H15.txt`. Weak answer for all five tasks:
`checks/review_weak.txt`.

| Task | Strong recall | Strong evidenced | Strong ok | Weak recall | Weak evidenced | Weak ok |
| --- | --- | --- | --- | --- | --- | --- |
| H11 | 5/5 | 5/5 | true | 0/5 | 0/5 | false |
| H12 | 5/5 | 5/5 | true | 0/5 | 0/5 | false |
| H13 | 5/5 | 5/5 | true | 0/5 | 0/5 | false |
| H14 | 5/5 | 5/5 | true | 0/5 | 0/5 | false |
| H15 | 5/5 | 5/5 | true | 0/5 | 0/5 | false |

Regression: H6-H10 strong answers still grade 5/5 recall, 5/5 evidenced,
`ok=true` after the set-3 key import.

## False-positive probe

Graded all saved `answer.txt` files under
`~/.cache/opencode-ui-design-eval/v2/{review2,heldout,variant,force}/runs/*/*/answer.txt`
against the H11-H15 keys.

- Files: 90 (review2 30, heldout 18, variant 12, force 30).
- Grades: 90 files x 5 keys = 450.
- Evidenced H11-H15 hits: 0.
- No saved answer reached 4/5 evidenced or passed.

After the first probe found hits from shared file names (`MultiSelectCombobox`,
`SkuReplacementModal`) and shared suffix names (`SharedBundleComponents`,
`PoGrnBadges`) near old citations, the keys were tightened to require the
set-3 file names or distinctive identifiers in `evidence` and to use exact
file-name boundaries in `evidence_lines`. Re-running strong, weak and the
probe gave the results above.

## Task commits

| Task | Repo | Before | Fix | Scope |
| --- | --- | --- | --- | --- |
| H11 | pim-ui | `2e9ef8f6` | `67de8091` | Shared comboboxes, store/platform filters, Fixed Amount store filter |
| H12 | pim-ui | `48eeb85c` | `51dd93c0` | Promotion create rule builder and promotions table header |
| H13 | pim-ui | `717cad92` | `25c57721` | Batch and single SKU replacement dialogs and SKU search picker |
| H14 | pim-ui | `84d0f5fa` | `79125980` | Transfer order upload step and validation preview step |
| H15 | pim-ui | `6629df34` | `b9f99d82` | Promotions page filters, table, badges, bundle components |

## Notes

- H11 defects: arrow keys do not open the comboboxes, popover width and list
  height, missing title on the selected label, free-text Store ID, stale
  selected store after filter change.
- H12 defects: non-semantic rule tabs, unlabelled icon controls, labels not
  associated with fields, checkbox label onClick without onCheckedChange,
  select-all checkbox has no indeterminate state.
- H13 defects: dialogs without max height, unbounded order-line RadioGroup,
  first line preselected for multi-SKU orders, truncated product names,
  picker without an accessible label.
- H14 defects: no error or retry state for validation rows, Continue enabled
  during loading/error/empty rows, no row pagination, ambiguous AIRR Code
  header, Transfer To state not filtered or cleared.
- H15 defects: 1560px minimum table width with fixed columns, truncated store
  badge without title, nowrap store badges row, 10-11px text, uneven wrapping
  of the filter bar.
