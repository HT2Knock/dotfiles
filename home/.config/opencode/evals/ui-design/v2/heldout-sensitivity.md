# Held-out fix tasks HA, HB, HC sensitivity

Date: 2026-12-27. Fixtures were created with `python3 make_fixture.py partner-portal <sha> <dir>` from
the v2 directory under `~/.cache/opencode-ui-design-eval/v2/heldoutdev/<task>-{before,fix}`.
Dependencies were ensured with `python3 -c "import deps; deps.ensure('partner-portal','<sha>')"`.
The HC before commit is `b2564bfd399f731fb8c75ca75ba4a4750344f71a`; the abbreviated SHA in the
task note had a typo (`b2564bf399...`).

## Commands

For each fixture and task, from the fixture root:

```sh
cp <v2>/checks/heldout_check.mjs <fixture>/__eval_heldout_check.mjs
cd <fixture> && node __eval_heldout_check.mjs <HA|HB|HC> <outdir>/out.txt <outdir>
rm -f <fixture>/__eval_heldout_check.mjs
```

Tasks ran one at a time. Servers were started by the check on free ports and stopped by the check.
The fix tree ran three times per task (first run plus two more in a row) with the same result.

## Result

| Task | Before ok | Fix ok | Failing check names on before |
| --- | --- | --- | --- |
| HA | false | true | `header_hit` (false), `th_hit` (true) |
| HB | false | true | `phone390.align_height`, `phone390.placeholder_fits`, `phone320.align_height`, `phone320.placeholder_fits` |
| HC | false | true | `alert.in_viewport` (false; alert box y = -3966) |

### HA

Before:

```json
{"task":"HA","checks":{"probe":{"header_box":{"x":0,"y":0,"width":983,"height":109,"bottom":109},"table_top":85,"table_bottom":1972,"point":{"x":120,"y":97},"hit_tag":"TH","hit_section":"TABLE","header_hit":false,"th_hit":true,"row_count":15},"table_under_header":true,"header_hit":false,"th_hit":true,"console_ok":true,"consoleErrors":[],"ok":false},"error":null}
```

Fix (same on runs 1, 2, 3):

```json
{"task":"HA","checks":{"probe":{"header_box":{"x":0,"y":0,"width":983,"height":109,"bottom":109},"table_top":85,"table_bottom":2242,"point":{"x":120,"y":97},"hit_tag":"A","hit_section":"HEADER","header_hit":true,"th_hit":false,"row_count":15},"table_under_header":true,"header_hit":true,"th_hit":false,"console_ok":true,"consoleErrors":[],"ok":true},"error":null}
```

### HB

Before:

```json
{"task":"HB","checks":{"phone390":{"input_box":{"x":29,"y":208,"width":218.21875,"height":48},"button_box":{"x":255.21875,"y":207,"width":105.78125,"height":44},"align_top":true,"align_height":false,"tap_ok":true,"placeholder":"Search AWB or order number","placeholder_font":"16px geistMono, \"geistMono Fallback\", monospace","placeholder_width":249.59619140625,"content_width":168,"placeholder_names":true,"placeholder_fits":false,"overflow_ok":true,"screenshot":"hb-phone390.png","ok":false},"phone320":{"input_box":{"x":29,"y":208,"width":148.21875,"height":48},"button_box":{"x":185.21875,"y":207,"width":105.78125,"height":44},"align_top":true,"align_height":false,"tap_ok":true,"placeholder":"Search AWB or order number","placeholder_font":"16px geistMono, \"geistMono Fallback\", monospace","placeholder_width":249.59619140625,"content_width":98,"placeholder_names":true,"placeholder_fits":false,"overflow_ok":true,"screenshot":"hb-phone320.png","ok":false},"console_ok":true,"consoleErrors":[],"ok":false},"error":null}
```

Fix (same on runs 1, 2, 3):

```json
{"task":"HB","checks":{"phone390":{"input_box":{"x":29,"y":202,"width":218.21875,"height":48},"button_box":{"x":255.21875,"y":202,"width":105.78125,"height":48},"align_top":true,"align_height":true,"tap_ok":true,"placeholder":"AWB or order","placeholder_font":"16px geistSans, \"geistSans Fallback\", sans-serif","placeholder_width":97.83871459960938,"content_width":168,"placeholder_names":true,"placeholder_fits":true,"overflow_ok":true,"screenshot":"hb-phone390.png","ok":true},"phone320":{"input_box":{"x":29,"y":202,"width":148.21875,"height":48},"button_box":{"x":185.21875,"y":202,"width":105.78125,"height":48},"align_top":true,"align_height":true,"tap_ok":true,"placeholder":"AWB or order","placeholder_font":"16px geistSans, \"geistSans Fallback\", sans-serif","placeholder_width":97.83871459960938,"content_width":98,"placeholder_names":true,"placeholder_fits":true,"overflow_ok":true,"screenshot":"hb-phone320.png","ok":true},"console_ok":true,"consoleErrors":[],"ok":true},"error":null}
```

### HC

Before:

```json
{"task":"HC","checks":{"intercepted":true,"alert_visible":true,"alert":{"box":{"x":16,"y":-3966,"width":358,"height":66},"text":"The server could not mark this return good. Try again.","viewport":{"width":390,"height":844,"scrollY":4597,"scrollHeight":5546},"in_viewport":false},"console_ok":true,"consoleErrors":[],"ok":false},"error":null}
```

Fix (same on runs 1, 2, 3):

```json
{"task":"HC","checks":{"intercepted":true,"alert_visible":true,"alert":{"box":{"x":16,"y":389,"width":358,"height":66},"text":"The server could not mark this return good. Try again.","viewport":{"width":390,"height":844,"scrollY":262,"scrollHeight":5790},"in_viewport":true},"console_ok":true,"consoleErrors":[],"ok":true},"error":null}
```

## Risks

- HB at 320 px is tight: the fix placeholder width is 97.84 px against 98 px of content width.
  The check uses the computed `::placeholder` font after `document.fonts.ready` and a 1 px
  tolerance, so a small font metric change can move this result. A wider font fallback would fail
  the fix tree.
- HB `align_top` passes on the before tree because the 1 px top difference is inside the
  required 1 px tolerance. The before tree fails on `align_height` and `placeholder_fits`.
- HC runs on the phone layout at 390 x 844. On the before tree the alert mounts above the list
  and stays far above the viewport after clicking the last row.
- HC allows only console errors that mention the intercepted 500 status or the
  `returns/outcomes` path; any other new console error fails the check.
- Port 0.16 px margin means the HB fit check depends on the Geist font loading in the fixture.
  The check waits for `document.fonts.ready` before measuring.
- The copied check prints an `lsof` usage warning on macOS during cleanup. It does not change
  the result; the child processes are stopped with `SIGTERM` first.
