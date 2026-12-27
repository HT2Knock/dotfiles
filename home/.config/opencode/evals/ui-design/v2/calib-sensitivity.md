# Calibrated behavior set K sensitivity

Date: 2026-12-27. Fixtures were created from the v2 directory with
`python3 make_fixture.py partner-portal <sha> <dir>` under
`~/.cache/opencode-ui-design-eval/v2/calibdev/<id>-{before,fix}`.
Dependencies were ensured with
`python3 -c "import deps; deps.ensure('partner-portal','<sha>')"`.
All before commits build. K3 has a package change between before and fix:
`0a7199c` uses `server-only: ^0.0.1` and `6408c49` pins `server-only: 0.0.1`;
the other pairs share one `package-lock.json` hash. K1 fix `78492fb` is the
K4 before tree.

## Commands

For each fixture and task, from the fixture root:

```sh
cp <v2>/checks/calib_check.mjs <fixture>/__eval_calib_check.mjs
cd <fixture> && node __eval_calib_check.mjs <K1..K6> <outdir>/out.txt <outdir>
rm -f <fixture>/__eval_calib_check.mjs
```

Tasks ran one at a time. Each check starts the stub PIM and `next dev` on free
ports, signs in once per process, and stops its servers. The fix tree ran three
times per task in a row with the same result.

For the preview check, from each before fixture root:

```sh
node <v2>/checks/preview.mjs <K1..K6> <outdir>/ready.json
```

The preview process was stopped with SIGTERM after the ready file appeared.
All six previews returned a base URL with no error. K3 and K4 preview seeds
were also read from the stub; both returned `total=1`.

## Forced failures and interception

- K2 stops the stub PIM process after sign-in, then navigates to `/uploads` to
  make the partner API unreachable.
- K3 starts an in-process proxy in front of the stub PIM and makes every
  `GET /api/v1/partner/damaged-returns/:id` return 500. Other paths pass
  through to the stub. The fix tree uses the normal page error path.
- K6 sets the Chromium virtual keyboard geometry override and checks the
  viewport setting and the position of the focused field and Submit button.
  It accepts a viewport that resizes content or controls that move above the
  emulated keyboard.

## Result

| Task | Before ok | Fix ok x3 | Failing check names on before |
| --- | --- | --- | --- |
| K1 | false | true | `status_check_visible` false; `status_ready_visible` true |
| K2 | false | true | `navigated` false; `alert_visible` false |
| K3 | false | true | `alert_visible` false; `message_ok` false |
| K4 | false | true | `uploads.status_visible` false, `uploads.reason_present` false; `record.status_visible` false, `record.reason_visible` false |
| K5 | false | true | `link_error_shown` false; `focus_ok` false |
| K6 | false | true | `meta_resizes` false; `submit_above_keyboard` false |

## Details

### K1

Before: valid fields with a future returned time and two uploaded videos. Press
Submit. The status text stays `Ready to submit`, `status_check_visible=false`.
The field error and focus move to `#returnedAt` already occur.

Fix: the status text is `Check the fields marked with an error.`,
`status_check_visible=true`, `status_ready_visible=false`, focus stays on
`#returnedAt`.

### K2

Before: after sign-in the stub stops. `goto /uploads` fails to navigate within
15 s; body text is empty and no alert is visible. The server returns 500.

Fix: `navigated=true`, the page shows `My uploads did not load` and
`The partner API did not answer.`, and `alert_visible=true`.

### K3

Before: the proxy returns 500 for record 1. The page shows the generic Next
error page (`This page couldn’t load`), no application alert, and
`partner API failed` in the client error.

Fix: `alert_visible=true`, the page shows `The record did not load` and
`The partner API failed.`, `message_ok=true`.

### K4

Before: `/uploads` shows `Packing missing` and the record page shows
`Not uploaded`. The copy failure and its reason are absent on both pages.

Fix: the uploads row shows `Copy failed` and exposes the reason in the badge
text; the record page shows `Copy failed`, `The file is private...`, and the
Ops line. Both pages pass all four checks.

### K5

Before: fill the form, open the packing video link field, paste
`https://example.com/not-a-drive-file`, press Submit. The link input has no
invalid state or error, the active element is a button outside the card, and
no link error is visible.

Fix: the link input has `aria-invalid=true`, its error target has
`role="alert"` and says `This is not a Google Drive link...`, and focus is on
`#video-packing-link`.

### K6

Before: at 390 x 844 the viewport content is `width=device-width,
initial-scale=1`. With the keyboard rect at y=524 and height 320, the Submit
button is at y=784..832 (behind the keyboard) and `meta_resizes=false`.

Fix: the viewport content includes
`interactive-widget=resizes-content`, `meta_resizes=true`; in headless
Chromium the geometry override alone does not resize the layout viewport.

## Dropped candidates

- `9e58f5c` (early typing before scripts load): on the before tree the required
  item count updates to `6` within 100 ms after scripts release, so a
  user-visible check that waits for hydration cannot separate before from fix.
  The added end-to-end test also depends on the new `data-hydrated` attribute
  that the fix adds, not on a visible difference.
- `2fe3286` (upload progress inside each part): its parent `f311787` is in the
  excluded list.
- `77a80cb` (phone-first defaults and accessibility checks): its parent
  `5d24628` is in the excluded list.
- `3516660` (prefill damaged return from a row) and `c1a677c` (undo on Good
  rows): these add data and actions that are outside the listed
  rendered-behavior defect classes.

## Risks

- K1 needs two real video uploads to the stub S3 before Submit. The stub accepts
  a 4 KiB `video/mp4`; a slow machine can add time to the check.
- K2 relies on the dev server 500 behavior of the before tree; the fix tree
  paths are the normal page error path.
- K3's proxy intercepts every record GET. A future fix that catches the error
  in the client BFF or changes the route still passes if the page shows an
  error alert with a record-load message.
- K4 uses the before stub control endpoint (`78492fb` has it). The K4 preview
  can seed only a normal record on the before stub, not a failed copy.
- K5 needs the tracking lookup to fill the order, brand, and courier fields
  for `JT0028318431598`. The check has a manual fallback for the brand picker,
  order number, and courier.
- K6 only observes the viewport meta value or controls above the emulated
  keyboard inset. A fix that reacts only to `visualViewport` resize events is
  not observable in headless Chromium and would fail.
- K1 and K4 share commit `78492fb` as K1 fix and K4 before. Calibration
  outcomes for those two tasks are not fully independent.
- K3 before and fix use different dependency trees because `package-lock.json`
  changes `server-only` from a caret range to an exact pin.
- The copied check prints an `lsof` usage warning on macOS during cleanup. It
  does not change the result; the child processes are stopped with SIGTERM
  first.
