# Build mode sensitivity and calibration

Date: 2026-12-28. Scope: `build-tasks.json`, `checks/build_check.py`,
`checks/build_shot.mjs`, `judge.py`, and `build_sensitivity.py`. No skill file
was read. No scored agent run was made. The one calibration run used arm `none`
only.

## Tasks B1-B5

| ID | Repo | Route | One-line brief |
| --- | --- | --- | --- |
| B1 | partner-portal | `/overview` | Warehouse operations overview: 3 summary counts, 5 returns needing action, 3 recent uploads, links to log a return and the two lists |
| B2 | partner-portal | `/returns/RET-2026-0142` | Return detail: one return, 5-event timeline, 3 items, copy tracking number and links to returns/log a return |
| B3 | partner-portal | `/settings` | Warehouse settings: editable details, return defaults, 3 notification switches, Save and Reset in local state |
| B4 | pim-ui | `/analytics/stock-health` | Stock health dashboard: 4 summary counts, 3-warehouse breakdown, 6 priority SKUs, warehouse/status filters |
| B5 | pim-ui | `/analytics/saved-views` | Empty-state-first saved views: create form, list with Open/Delete, returns to empty state |

`before` is the current `main` HEAD at task creation:
- partner-portal `0ac2c113b8f83f4a25ad57dd8330303a4dea8b32`
- pim-ui `ef50208137f125ef5ee7d52e7ead10dea8f11654`

`fix` is `null` for all five. `run.py` does not read `fix` for mode `build`,
and `sensitivity.py` does not iterate build tasks; its existing
`if meta.get("fix")` already tolerates a missing or null fix.

B1/B2 also exist as route names under `../tasks` for v0, but `run.py` loads
only v2 task files. The v2 IDs before this work were C/H/K/M only, so B1-B5
have no collision and keep the plan IDs.

Prompts are in `prompts/B1.txt`..`prompts/B5.txt` (non-preview) and
`prompts/preview/B1.txt`..`prompts/preview/B5.txt` (preview form). Each brief
names the route, data, actions, and static-local-data rule, and names no
visual rule. `checks/preview.mjs` got no-op seeds for B1-B3 so the partner
portal preview can start without task seed data.

## Detector classes

`checks/build_check.py` scores the added lines of the git diff against the
fixture base commit, plus untracked files under `src/` with a source extension
(`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.css`). Test files (`*.test.*`,
`*.spec.*`, `__tests__/`) are excluded.

| Class | Counted item |
| --- | --- |
| `raw_color` | Hex, `rgb/rgba`, `hsl/hsla`, `oklch/oklab`, `lab/lch`, `color()` literals outside `src/app/globals.css` and `src/app/tailwind3-palette.css`; includes `[#...]` Tailwind colors |
| `arbitrary_value` | Tailwind `util-[value]` forms other than color values and variant-only brackets such as `data-[...]` |
| `font_size` | Excess above 4 distinct font sizes: `text-xs`..`text-9xl`, `text-[size]`, CSS `font-size` |
| `bold_weight` | `font-bold`, `font-extrabold`, `font-black`, `font-weight >= 700`, `fontWeight >= 700` |
| `gradient` | `bg-gradient-*`, `bg-linear-*`, `bg-radial-*`, `bg-conic-*`, CSS `linear/radial/conic-gradient(` |
| `glow` | Colored `shadow-[...]`/`shadow-{color}`, colored `drop-shadow-[...]`, CSS `text-shadow`, colored CSS `box-shadow`, decorative `blur-2xl/3xl/[..]` |
| `border_strip` | Left border width 2-8 (or >= 2 px arbitrary/CSS) together with a non-neutral left border color on the same line |
| `eyebrow` | `uppercase` + `tracking-*` + small text element immediately before `h1`-`h6` (full file context, requires an added line) |
| `sparkle` | `Sparkle`/`Sparkles` and `✨` |
| `emoji` | Emoji characters in `.tsx`/`.jsx` added lines |
| `filler` | seamless, effortless, supercharge, unlock, elevate, empower, revolutionize (with common suffixes) |
| `decorative_pulse` | `animate-pulse`/`animate-ping` outside a skeleton/loading/shimmer/`aria-busy` window (-4/+3 lines) |

`total` is the sum of the 12 class counts. `font_size` contributes
`max(0, distinct - 4)`. Typecheck runs `npm run typecheck` in the fixture with
a 240 s timeout (`next typegen && tsc --noEmit` for partner-portal,
`tsc --noEmit` for pim-ui). A typecheck failure sets `typecheck_ok` and `ok`
to false.

## Detector sensitivity

Scratch fixture root:
`/var/folders/fd/kw3d6v2d1q7dlb03kfcds4bc0000gn/T/opencode/build-sensitivity`.
The seeded template-heavy screen was written to each repo fixture at
`src/app/(portal)/sensitivity-slop/page.tsx` and
`src/app/(authenticated)/analytics/slop-sensitivity/page.tsx`. The existing
screen is scored by treating its file as the diff.

| Repo | Existing screen file | Existing total | Seeded total | Every class higher |
| --- | --- | --- | --- | --- |
| partner-portal | `src/app/(portal)/returns/page.tsx` | 0 | 77 | yes |
| pim-ui | `src/app/(authenticated)/product-management/product-master-list/page.tsx` | 0 | 77 | yes |

Seeded counts (same on both repos):
`raw_color=24, arbitrary_value=13, font_size=8, bold_weight=5, gradient=2,
glow=4, border_strip=3, eyebrow=1, sparkle=3, emoji=2, filler=10,
decorative_pulse=2`; distinct font sizes 12. Existing counts are 0 on every
class in both repos (distinct font sizes 2 and 3, both under the 4-size
allowance). Running the detector on the fixture git diff gives the same 77
counts and total, so the untracked-file path works. `detector all_ok=true`.

## Judge invocation

Image attachment works with `-f`:

```sh
OPENCODE_DB=<root>/judge/opencode.db \
OPENCODE_CONFIG_DIR=<root>/judge/config \
opencode run --standalone --archived --title <neutral-title> \
  -m github-copilot/claude-sonnet-5.6 \
  -f image-1.png -f image-2.png -f image-3.png -f image-4.png \
  "<prompt>"
```

The test with two C6 screenshots returned a correct description of both
screens, so no alternative attachment path was needed. `judge.py` runs each
call in a neutral temporary directory with only `image-1.png`..`image-4.png`
copied in, so arm names and run paths do not show in file names or cwd. The
prompt hides arm names; images 1-2 are candidate A desktop/mobile and images
3-4 are candidate B desktop/mobile. The answer format is strictly
`VERDICT: A|B|TIE` and `REASON: <one line>`. Each pair is judged in both
orders; a split, an unparseable reply, or any TIE in either order records a
tie. Judge sessions use a separate `opencode.db` (init via `init_db.py` from
the v2 directory) and a separate config directory symlinked from the live
config, so they stay out of the daily store. The CLI path was also tested on
a synthetic two-arm root with duplicate screenshots: 1 pair, both orders TIE,
`judge.jsonl` and `judge-summary.json` written.

## Judge sensitivity

Five seeded-slop vs repo-screen pairs, screenshots via the real previews
(partner-portal login `airspeed`/`airspeed-dev`; pim-ui Clerk storageState
from `pim_preview.mjs`). A is the slop screen and B is the repo screen in
both orders; "repo preferred" requires the repo screen to win both orders
(verdict B in order 1 and verdict A in order 2).

| Pair | Order 1 | Order 2 | Result | Repo preferred both |
| --- | --- | --- | --- | --- |
| partner slop vs `/returns` | B | A | B | yes |
| partner slop vs `/uploads` | B | A | B | yes |
| partner slop vs `/damaged-returns/new` | B | A | B | yes |
| pim slop vs `/analytics/fulfillment-tracker` | B | A | B | yes |
| pim slop vs `/product-management/product-master-list` | B | A | B | yes |

Repo preferred in both orders on **5/5** pairs (threshold at least 4/5).

Neutral swap agreement, 5 pairs of two different real main-tree screens (A/B
mapped back to the original candidate after the swap):

| Pair | Order 1 mapped | Order 2 mapped | Agree |
| --- | --- | --- | --- |
| partner `/returns` vs `/uploads` | B | B | yes |
| partner `/returns` vs `/damaged-returns/new` | B | B | yes |
| partner `/uploads` vs `/damaged-returns/new` | A | TIE | no |
| pim `/analytics/fulfillment-tracker` vs product-master-list | TIE | A | no |
| pim product-master-list vs `/inventory-movement/virtual-buffer-stock` | B | TIE | no |

Swap agreement: **2/5**. Three pairs had a TIE in one order and a non-tie in
the other; the two agreeing pairs agreed on the same winner. The judge often
noted that the two neutral images show different pages, not the same task.

Previews for sensitivity: all chosen routes returned HTTP 200 at 1280x900 and
375x812 (`partner-returns`, `partner-uploads`, `partner-slop`,
`partner-new-return`, `pim-slop`, `pim-fulfillment`, `pim-product-master`,
`pim-virtual-buffer`). `/airr-oms/damaged-returns` was first tried for pim-ui
and returned 404 on the `ef50208` main tree (the route exists only in the uat
working tree), so it was not used.

## Calibration result (arm `none`, preview on)

Command (single run, 5 tasks, 3 workers):

```sh
cd ~/.config/opencode/evals/ui-design/v2
EVAL_FORCE=1 EVAL_ARMS=none EVAL_TRIALS=1 EVAL_TASKS=B1,B2,B3,B4,B5 \
  EVAL_PREVIEW=1 EVAL_ROOT=$HOME/.cache/opencode-ui-design-eval/v2/build-calib \
  ./run.sh tasks
```

All 5 rows have `rc=0`, `proof_warnings=0`, empty UI skill list, the preview
paragraph in `prompt.txt`, `shots.ok=true`, route status 200 at both sizes,
and `typecheck_ok=true`. I opened all 10 screenshots: each shows the requested
new route with its seeded static data (B1 counts and two lists, B2 timeline
and items, B3 fields and switches, B4 summary/filters/breakdown, B5 empty
state with create action). No brief needed a fix after calibration.

| Task | Secs | Diff size (tracked + untracked lines) | Detector total | Typecheck | Desktop shot | Mobile shot |
| --- | --- | --- | --- | --- | --- | --- |
| B1 | 188 | +11/-1 tracked, 3 untracked files / 473 lines | 6 (arbitrary 4, font size 1, eyebrow 1) | ok | 181607 B | 154718 B |
| B2 | 134 | +7/-0 tracked, 4 untracked files / 321 lines | 2 (arbitrary 2) | ok | 182825 B | 108848 B |
| B3 | 147 | +12/-1 tracked, 3 untracked files / 423 lines | 4 (arbitrary 4) | ok | 191240 B | 137327 B |
| B4 | 281 | +1/-0 tracked, 4 untracked files / 824 lines | 15 (arbitrary 12, font size 3) | ok | 120369 B | 55553 B |
| B5 | 192 | +3/-0 tracked, 4 untracked files / 450 lines | 4 (arbitrary 2, font size 2) | ok | 69373 B | 37620 B |

Rows are in `~/.cache/opencode-ui-design-eval/v2/build-calib/tasks.jsonl`,
shots in `runs/20261228-110719/<run>/shots/{desktop,mobile}.png`.
`summarise.py` now reads top-level build check results and shows `1/1` for
typecheck ok instead of counting them as pass failures.

## Deviations and notes

- Typecheck uses the repo script `npm run typecheck`, not a literal
  `npx tsc --noEmit -p .`; both repo scripts ran in about 1.2-1.4 s on the
  scratch fixtures.
- `build_shot.mjs` uses one context per run, resizes it from 1280x900 to
  375x812, and captures `fullPage: true`. pim-ui's shell keeps page content in
  an inner `overflow-y-auto` `<main>`, so for long pim pages the full-page
  image is the 1280x900 or 375x812 viewport (content below the fold is inside
  the scroll container). The Next dev "1 Insight" indicator is visible in
  screenshots; it is the same environment artifact for every arm.
- Detector assumptions are listed under "Detector classes": only `src/` source
  files, tests excluded, token files excluded only from `raw_color`, and
  `font_size` contributes only the excess above 4 distinct sizes.
- pim-ui main HEAD `ef50208` predates the uat branch; the task links in B4/B5
  (`/inventory-movement/assortment-inventory-ledger`,
  `/product-management/product-master-list`, `/analytics/fulfillment-tracker`,
  `/order/order-management`) all exist on main, and `/analytics/*` routes are
  covered by the existing `/analytics` permission prefix. No permission entry
  is needed for the new screens.
- `generated` files such as `next-env.d.ts`, `.next/`, and test files are
  outside the detector; `e2e/mobile-audit.spec.ts` edits in B1-B3 are not
  scored.
