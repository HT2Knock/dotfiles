# Held-out review set 3 selection

Date: 2026-12-27. Rule fixed before tasks were chosen: fix commits on main in
`pim-ui` and `partner-portal` whose diff touches `.tsx` or `.css` files and
whose message says fix, polish, a11y, review or follow-up. Commits already
used as `before` or `fix` in `tasks.json`, `heldout-tasks.json`,
`calib-tasks.json`, `pim-tasks.json`, `review-tasks.json` and `keys/H3.md` to
`keys/H5.md` are excluded.

Each candidate was read newest first. A candidate is kept only when at least
five defects are findable from the before-tree source of at most four named
files and at least four of five defects are interface defects (layout,
accessibility, states, copy, visual), not business logic or data.

## Candidates

| # | Date | Repo | Hash | Subject | Decision | Reason |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 2026-12-24 | pim-ui | `692ac07b` | fix(ADAM-1467): the promotion id of the Stuck reason column lists the orders it stuck | rejected | One filter-state logic defect; no UI defects to review. |
| 2 | 2026-12-23 | pim-ui | `b5c42edd` | fix(assortment): scope L1/L2/L3 export by Client Group (#752) | rejected | Export query and disabled-state business rule; fewer than five defects. |
| 3 | 2026-12-21 | pim-ui | `af24352c` | fix(ADAM-1453): Option 1 — manual unlisted L3 allocation UI (#746) | rejected | New allocation option and copy notes; fewer than five defects. |
| 4 | 2026-12-21 | pim-ui | `29835556` | feat(ADAM-1294): Chat Insights with AI insights, quality checks and review fixes (prod) (#738) | rejected | Feature release commit, not a fix commit; large redesign with new panels, not five focused defects in named files. |
| 5 | 2026-12-17 | pim-ui | `a2aecfd3` | fix(ADAM-1148): export the Allocation Sync to SC columns from the Sync tab | rejected | Export query parameter logic; no UI defect. |
| 6 | 2026-12-17 | pim-ui | `e1bd2ba0` | fix(ADAM-1148): label the Allocation Sync to SC export button Export | rejected | One button label copy change. |
| 7 | 2026-12-10 | pim-ui | `408409f2` | fix(promotion-picker): say gifts match on seller SKU in exact search (#706) | rejected | One picker copy line. |
| 8 | 2026-12-10 | pim-ui | `09985b38` | fix: checks | rejected | Formatting and test changes only. |
| 9 | 2026-12-04 | pim-ui | `2d40ae8b` | fix: add seller center brand filter in l3 sku blacklist | rejected | New brand filter logic and filter grid; mostly business logic, fewer than five interface defects. |
| 10 | 2026-12-03 | pim-ui | `b923c7cf` | fix: filters | rejected | Filter URL state refactor and new filters; mostly business logic, not five interface defects. |
| 11 | 2026-12-01 | pim-ui | `67de8091` | fix(ADAM-1343): order store pickers by brand and remove the shop code from names (#668) | kept H11 | Five interface defects in four files: arrow keys do not open comboboxes, popover width/height, missing title, free-text Store ID, stale store selection. |
| 12 | 2026-11-30 | pim-ui | `4a5fbc51` | fix(ADAM-1322): no enable without a channel, no Edit during a save, Sep month name | rejected | One UI file with only four distinct defects (month text, enable-without-channel, Edit during save, Edit accessible name). |
| 13 | 2026-11-30 | pim-ui | `51dd93c0` | Merge pull request #665 from AIRR-Labs/fix/ADAM-1343-promotion-ui-quick-wins | kept H12 | Five interface defects in two files: non-semantic tabs, unlabelled icon controls, unassociated labels, checkbox label onClick, select-all indeterminate. |
| 14 | 2026-11-30 | pim-ui | `408c3868` | fix(ADAM-1355): lock config inputs while saving; match carrier and group names in any case | rejected | Two defects: inputs stay enabled during save and custom option case matching; fewer than five. |
| 15 | 2026-11-27 | pim-ui | `3a09dbfe` | fix: test | rejected | Test files only. |
| 16 | 2026-11-27 | pim-ui | `60ef4de5` | fix(ADAM-1176): rename listing status Live to Active | rejected | One label copy change. |
| 17 | 2026-11-27 | pim-ui | `ed97e2b2` | fix(ADAM-1330): send trademark IDs as an array | rejected | Request data shape change; no UI defects. |
| 18 | 2026-11-27 | pim-ui | `c59d408a` | fix(inventory): share the L3 overview picker between Fixed Amount and Virtual Buffer (#653) | rejected | Picker data source and candidate data model change; fewer than five interface defects. |
| 19 | 2026-11-27 | pim-ui | `179811a5` | fix(ADAM-1377): subtract other platforms' stock in the Result card | rejected | Stock calculation logic; no UI defect. |
| 20 | 2026-11-26 | partner-portal | `9e58f5c7` | fix(ADAM-1343): count the text a user types before the page has finished loading | rejected | Early-typing hydration state fix; fewer than five defects. Only partner-portal candidate in the first 15; it did not qualify. |
| 21 | 2026-11-25 | pim-ui | `fa9ac3b5` | fix(ADAM-1312): tracker page spacing, header tooltip on top, status mix bar tooltip | rejected | At most four source-findable defects (page padding needs parent layout, tooltip stacking, bar keyboard access, tooltip content); fewer than five. |
| 22 | 2026-11-20 | pim-ui | `2815f77a` | fix(ADAM-1333): the sticky header follows the box that really scrolls vertically | rejected | One sticky-header scroller detection defect. |
| 23 | 2026-11-19 | pim-ui | `920df153` | fix(ADAM-1334): no nested controls in the backorder row, derive units per bundle for older backends | rejected | One nested-control accessibility defect plus units data logic. |
| 24 | 2026-11-19 | pim-ui | `33ab3e25` | fix(ADAM-1334): make the backorder header follow the page and sort platforms by qty | rejected | Sticky-header ref defect and platform sort order; fewer than five. |
| 25 | 2026-11-18 | pim-ui | `c2c0e568` | fix(ADAM-1329): keep the table header under the app bar while the page scrolls | rejected | One sticky-header defect. |
| 26 | 2026-11-18 | pim-ui | `4b0fff70` | fix(ADAM-1244): block identical SKUs in batch replacement and show why orders failed (#593) | rejected | Business validation and error message changes; fewer than five UI defects. |
| 27 | 2026-11-18 | pim-ui | `25c57721` | fix(ADAM-1213): add search and max height to the SKU replacement popup (#554) | kept H13 | Five interface defects in four files: dialog max-height, unbounded RadioGroup, preselected first line, truncated product names, missing picker label. |
| 28 | 2026-11-18 | pim-ui | `a09cbe6f` | fix(promotion): let bulk edit timeline change the start of a started promotion (#588) | rejected | Bulk edit timeline business rule; no five UI defects. |
| 29 | 2026-11-16 | pim-ui | `99c9af9d` | fix(ADAM-1286): tie the trademark filter label to its field | rejected | One label association defect. |
| 30 | 2026-11-16 | pim-ui | `e5caa4ac` | fix(ADAM-1286): share the trademark id parsing, drop a non-numeric id and the unused sort value | rejected | Input parsing logic and tests; no five UI defects. |
| 31 | 2026-11-16 | pim-ui | `76fe4ec7` | fix(ADAM-1286): give the chunked batch tests a service answer with results | rejected | Test change only. |
| 32 | 2026-11-16 | pim-ui | `01e08143` | fix(ADAM-1194): keep the page when a log row is opened and make Export download (#544) | rejected | Two defects: drawer resets page and Export does not download; fewer than five. |
| 33 | 2026-11-06 | pim-ui | `b3bf559a` | fix(ADAM-1194): keep the page when a log row is opened and make Export download | rejected | Earlier form of `01e08143`; two defects. |
| 34 | 2026-11-02 | pim-ui | `f16de537` | fix(ADAM-1153): tint an ended Active promotion row grey (#533) | rejected | One row color and legend visual defect. |
| 35 | 2026-11-01 | pim-ui | `d98f31d9` | fix(ADAM-1181): clarify bundle allocation display in the L1 to L3 overview (#532) | rejected | Bundle allocation data/calculation and copy; fewer than five interface defects. |
| 36 | 2026-10-29 | pim-ui | `020cb8aa` | fix(ADAM-1115): render valid preview status in green | rejected | One status color defect. |
| 37 | 2026-10-29 | pim-ui | `79125980` | fix(ADAM-1115): align transfer Excel upload validation and preview | kept H14 | Five interface defects in two files: missing rows error/retry, Continue enabled during load/error/empty, no pagination, ambiguous AIRR Code header, Transfer To state. |
| 38 | 2026-10-27 | pim-ui | `0e5ba2e7` | fix(ADAM-1126): satisfy strict UUID fallback typing | rejected | TypeScript typing change; no UI defects. |
| 39 | 2026-10-26 | pim-ui | `1e885eea` | fix: rename L1 detail brand reference code label (#511) | rejected | One label copy change. |
| 40 | 2026-10-26 | pim-ui | `c1bd5513` | fix: restore L2 preview Seller SKU label after form merge (#510) | rejected | One label copy change. |
| 41 | 2026-10-26 | pim-ui | `7234dbc1` | fix: label L2 bulk preview errors as Seller SKU (#508) | rejected | One label copy change. |
| 42 | 2026-10-26 | pim-ui | `bf1b426e` | fix(ADAM-1007): show L1 SKU details before preview | rejected | New inline lookup feature plus row key/race fixes; fewer than five interface defects. |
| 43 | 2026-10-22 | pim-ui | `5a452fcf` | fix(inventory): show fixed L2 rows and seller SKU (#499) | rejected | Two display additions (Fixed badge, seller SKU). |
| 44 | 2026-10-22 | pim-ui | `9dd367d7` | fix(ADAM-1121): show the STG gift's own L2 seller SKU instead of the parent L1 code | rejected | One data/copy change. |
| 45 | 2026-10-22 | pim-ui | `ca819e58` | fix(ADAM-1119): remove the Play icon from the Run L1 -> L2 allocation button (not in the mock) | rejected | One icon removal. |
| 46 | 2026-10-22 | pim-ui | `fae4a702` | fix(ADAM-1119): caption says Gifts without L3 listings only, as in the mock | rejected | One caption copy change. |
| 47 | 2026-10-19 | pim-ui | `5cf846e7` | fix(ADAM-1007): align transfer creation width and test interaction | rejected | Layout width, label association and id props: at most four related defects. |
| 48 | 2026-10-15 | pim-ui | `4f0d5724` | fix(ui): remove blank paragraphs from read-only descriptions | rejected | One content rendering defect. |
| 49 | 2026-10-15 | pim-ui | `e76de367` | fix(sku): show packshot first in L1 list thumbnail | rejected | One thumbnail order change. |
| 50 | 2026-10-15 | pim-ui | `53f73487` | fix(ADAM-1052): require reprocess reason in OMS UI (#446) | rejected | Two state/required-field defects. |
| 51 | 2026-10-15 | pim-ui | `fc6ae71e` | fix: rename l3 and l8 naming | rejected | Naming copy change. |
| 52 | 2026-10-15 | pim-ui | `d1bd7ea4` | fix: use cancelled as the new status match assortment status | rejected | Status data mapping change. |
| 53 | 2026-10-15 | pim-ui | `40e54204` | feat: fix filtering and layout, allow to copy selling unit code (#462) | rejected | Button wrapper prevents copy, missing titles/tooltips, visible Reset; at most three or four interface defects plus data hook refactor. |
| 54 | 2026-10-14 | pim-ui | `f941516e` | fix: filter layout for oms promotions | rejected | Filter layout restyle and copy tweaks; fewer than five concrete defects. |
| 55 | 2026-10-14 | pim-ui | `b9f99d82` | fix: oms promotions ui detail page | kept H15 | Five interface defects in four files: 1560px min width fixed columns, truncated store badge, nowrap store badges, tiny 10-11px text, uneven filter row. |

Kept tasks: H11 `67de8091`, H12 `51dd93c0`, H13 `25c57721`, H14 `79125980`,
H15 `b9f99d82`. All are in `pim-ui`. No partner-portal candidate qualified:
its only candidate was `9e58f5c7` and it was not in the first 15 candidates
by date.
