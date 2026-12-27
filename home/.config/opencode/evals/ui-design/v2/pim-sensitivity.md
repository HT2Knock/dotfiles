# Calibrated behavior set M sensitivity

Date: 2026-12-27. Fixtures were created from the v2 directory with
`python3 -c "import deps; deps.ensure('pim-ui','<sha>')"` and
`python3 make_fixture.py pim-ui <sha> <dir>` under
`~/.cache/opencode-ui-design-eval/v2/pimdev/<id>-{before,fix}`. Tasks ran one at
a time. Each check starts its own preview server through `checks/pim_preview.mjs`
on free ports, signs in once, runs one Playwright flow, and stops its server.

## Commands

For each fixture and task, from the fixture root:

```sh
cp <v2>/checks/pim_check.mjs <fixture>/__eval_pim_check.mjs
cd <fixture> && EVAL_HARNESS_DIR=<v2> node __eval_pim_check.mjs <M1..M8> <outdir>/out.txt <outdir>
rm -f <fixture>/__eval_pim_check.mjs
```

## Result

| Task | Before ok | Fix ok x3 | Failing check names on before |
| --- | --- | --- | --- |
| M1 date picker height | false | true | `calendar_full_height`; `days_visible` |
| M2 tooltip clipped | false | true | `tooltip_visible` |
| M3 Columns menu bounds | false | true | `within_viewport` |
| M4 drawer actions off-screen | false | true | `correct_in_view`; `void_in_view` |
| M5 history long AWB overflow | false | true | `no_horizontal_overflow`; `text_inside_dialog` |
| M6 mobile panel focus | false | true | `focus_inside`; `tab_trapped`; `focus_restored` |
| M7 drawer focus return | false | true | `focus_restored` |
| M8 GRN long ID overlap | false | true | `receipt_no_overlap`; `po_no_overlap` |

All 32 runs had `blocked_writes=0` and no check error. The fix tree ran three
times in a row per task with the same result.

## Forced data and interception

Every check routes the GET responses its page needs to fixed JSON with
`page.route`, and routes the user profile GET with a fixed permission set. Other
GET requests continue to the read-only proxy. Non-GET requests to `/api/` are
fulfilled inside the browser and never reach the proxy. The checks do not click
actions that write data.

- M1 routes the fulfillment tracker overview and reads the calendar height.
  Before: calendar height 36 px and 0 day buttons inside the calendar box. Fix:
  calendar height 333 px and 62 day buttons inside the box.
- M2 routes the fulfillment tracker overview and courier tab. Before: the
  tooltip rect is 655..703 px inside a scroll box that clips at 678.5 px. Fix:
  the tooltip is in a portal at 582..631 px, inside the viewport with no clipping
  ancestor.
- M3 routes an empty inventory ledger list and uses a 1280 x 400 viewport.
  Before: the Columns popover is 484 px tall with `top=-278` and `overflow-y:
  visible`. Fix: `top=8`, `bottom=208`, `overflow-y: auto`, and the last option
  is reachable by scrolling.
- M4 routes a damaged return list and detail with 18 items at 390 x 844. Before:
  Correct and Void are at y=1123..1155, below the viewport. Fix: both are at
  y=800..832, inside the viewport and hit-testable.
- M5 routes a damaged return detail with one corrected-history event whose AWB
  has 96 repeated digits. Before: text right edge 769.8 px in a 390 px dialog and
  the history list has 404 px of horizontal overflow. Fix: text right edge
  365.5 px and 0 px overflow.
- M6 routes the PO/GRN feature, options, lists, alerts and export jobs and uses
  a 390 x 844 viewport with one unread alert. Before: opening Alerts leaves focus
  outside the dialog, Tab leaves the panel, and Escape leaves focus on the body.
  Fix: focus enters the panel, six Tab presses stay inside it, Escape closes it
  and returns focus to the `Alerts, 1 unread` button.
- M7 routes a damaged return list and detail. Before: closing the drawer with
  the Close button leaves focus on `<body>`. Fix: focus returns to the
  `AWB-EVAL-101` row button.
- M8 routes a GRN list row with a 44-character PO number and a 49-character
  receipt ID at 1500 x 900. Before: both text ranges cross the cell edge and
  overlap the next column. Fix: the receipt wraps inside its cell (height 60 px)
  and the PO number is clipped inside its cell; both have 0 visible overlap.

## Preview

`checks/pim_preview.mjs` started with the scrubbed environment, signed in with
`@clerk/testing`, and served the preview through the read-only proxy in all
sensitivity runs. `prompts/preview/M1.txt` to `M8.txt` point to the task route
and use `{URL}` and `{SESSION}`. The checks route their own GET data, so live
UAT changes do not change the check outcome.

## Dropped candidates

- `92d8a6f2` phone search row: a one-line width change; placeholder clipping
  depends on font metrics and is close to a plain layout edit the baseline can
  make directly.
- `0fe5d68b` Evidence badge line wrap: the table has a fixed minimum width, so
  the wrapped state depends on the viewport width and is less stable than M5.
- `2317b0d5`, `82a16200`, `bb11e01b`, `e2ab4d63`, `657d875d` L1-L3 table layout
  commits: data-heavy pages with several interleaved layout commits and a shared
  branch history.
- `6c3123c2` duplicate invalid recipient: validation message duplication, not a
  rendered-behavior defect class.
- `85ee8121` email config table at 1280 px: one column minimum width; similar
  overlap class as M8 and needs more config list routes.
- `9b928b01` hover-only remove button on touch: a valid hidden-action defect but
  needs image or whitelist seed state to reach the button.
- `adc9cb04` delete-dialog focus: older promotion page with more seed data;
  M6 and M7 already cover dialog focus.
- `a18e063e` L1 AIRR code search combobox: a large feature commit with a new
  component, not a small fix.
- `3f33e0af` client hierarchy dialog: the dialog change is an animation class;
  the other change is navigation and permission behavior.
- `31daa9c2`, `e554a982`, `94951381`, `0bb09408`, `3f11cbff`: error handling,
  listing logic or filter state changes outside the rendered-behavior classes.
- Excluded commits 47261482, a0497f13, 36830569, 13a699a4, f2c38326, 7df7399b,
  549aa563, 7f020a7d, 64faaeef, 96ac49b5, 7cebbbb3, d24b0d4b, 809c623a were not
  used as before or fix.

No sensitivity candidate was dropped after testing.

## Risks

- Every check needs Clerk sign-in and the UAT API through `pim_preview.mjs`.
  Sign-in failure or a rate limit causes a check error.
- The checks route the user profile response with fixed permissions. A change to
  the profile path or permission key in a fixture tree breaks the route.
- M1 looks for `[data-slot="calendar"]`; a fix that replaces the calendar root
  without this attribute fails to find the calendar.
- M2 matches the tooltip by exact visible text; a fix that changes the copy
  fails to find a tooltip.
- M3 looks for the Radix popper wrapper or a visible dialog with the Columns
  text; a fix that renders the menu in another element type can miss it.
- M4 and M5 rely on the damaged return raw schema with both old and new field
  names; a future API field change in the fixture trees can change the fixture
  shape.
- M6 and M8 route the PO/GRN endpoints used by the December trees; the fixed
  options response has no client groups, brands, vendors or warehouses.
- M8 uses the standard column set at 1500 x 900. A different viewport tier hides
  the Receipt ID column and fails to find the text.
