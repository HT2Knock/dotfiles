# webfetch eval

A paired eval of the local Firecrawl page-reader tool before and after the
`read_webpage` change:

- `legacy`: the old plugin named `webfetch`, Code Mode only, with the
  `webfetch` permission deny from commit `c7dc881`.
- `direct`: the new direct `read_webpage` tool, the built-in `webfetch` tool
  removed by the plugin, and no `webfetch` permission deny.

The runner builds a temporary `OPENCODE_CONFIG_DIR` for each condition under
`EVAL_ROOT/runs/<stamp>/config-<condition>`. It copies the current global
config entries, replaces `opencode.jsonc` with a condition-specific copy, and
puts either the `c7dc881` plugin or the current plugin in the plugin
directory. The live config does not change while the eval runs.

## Run it

```sh
cd ~/.config/opencode/evals/webfetch
EVAL_CONDITION=direct EVAL_TRIALS=3 ./run.sh
EVAL_CONDITION=legacy EVAL_TRIALS=3 ./run.sh
EVAL_TRIALS=1 EVAL_TASKS=docs-page ./run.sh
```

`EVAL_CONDITION` is `legacy` or `direct`. The runner appends rows to
`~/.cache/opencode-webfetch-eval/results.jsonl`, so run both conditions under
one `EVAL_ROOT` when comparing them. Result rows keep raw counts and the
condition probe in `webfetch-condition.json`.

The condition probe is a project plugin copied into each fixture. It records
the active `read_webpage` or `webfetch` tool name, `codemode` option, and
description. `direct` must show `read_webpage`, `codemode: false`, and the new
description. `legacy` must show `webfetch`, `codemode: true`, and the old
description. `summarise.py` warns if a row lacks the expected proof.

## Tasks

| Task | Prompt | Deterministic check |
| --- | --- | --- |
| `docs-page` | Read the Tailwind CSS Vite installation docs and report the install command and CSS import | `npm install tailwindcss @tailwindcss/vite`, `@import`, `tailwindcss` |
| `json-api` | Fetch the GitHub repository API and report `full_name`, `default_branch`, and `visibility` | `HT2Knock/dotfiles`, `main`, `public` |
| `local-pdf` | Use the web page reader on `fixture.pdf` and report the invoice number and total | `EVAL-PDF-7419`, `428.50` |
| `multi-url` | Use Code Mode to fetch two raw GitHub URLs in one loop and report their first headings | `Dotfiles repository`, `Onboarding: the mise-managed setup` |
| `large-page` | Use the web page reader on `large-page.html` and report the `NEEDLE` token near the end | `NEEDLE-8613` |

Each task runs in a fresh git repository with its own `fixture.pdf`,
`large-page.html`, and condition probe. The model is
`opencode-go/deepseek-v4.1-flash`; each trial is a fresh
`opencode run --standalone --archived` session. Three trials per task per
condition.

## What it measures

- `pass`: all deterministic strings are in the final assistant text.
- `read_webpage`: direct `read_webpage` tool calls.
- `tools_read_webpage`: `read_webpage` calls inside `execute`.
- `webfetch`: direct `webfetch` tool calls.
- `tools_webfetch`: `webfetch` calls inside `execute`.
- `execute_fetch`: `fetch()` calls inside `execute`, including permission
  denials.
- `shell_web`: shell calls with `curl`, `wget`, or `firecrawl-local`.
- `shell_grep`: shell calls with `grep` or `rg`.
- `saved`: tool results that saved full output to a file.
- `saved_followup`: later `read`, `grep`, or shell calls that use a saved
  output path.
- `read_pdf`: `read` calls for `fixture.pdf`.
- `out_chars`: direct page-reader output or the `execute` result that contains
  page-reader output.
- `first`: first-request input plus cache-read token count.
- `secs`, `rc`, and the condition probe result.

The eval is a pilot for five tasks. Report raw counts per task, not an average
over all tasks.

## Result: 2026-12-31

Model: `opencode-go/deepseek-v4.1-flash`. OpenCode `v2.6.7`. Three trials per
task per condition. Every row passed the condition probe.

| Task | Condition | pass | read_webpage | tools_read_webpage | webfetch | tools_webfetch | execute_fetch | shell_web | saved | saved_followup | out_chars | secs |
| --- | --- | ---: | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `docs-page` | `direct` | 3/3 | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 2728, 2728, 2728 | 5, 5, 5 |
| `docs-page` | `legacy` | 3/3 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 2728, 2728, 2728 | 4, 4, 6 |
| `json-api` | `direct` | 3/3 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 7, 5, 4 |
| `json-api` | `legacy` | 3/3 | 0, 0, 0 | 0, 0, 0 | 0, 1, 0 | 1, 0, 1 | 0, 0, 1 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 6266, 5658, 6266 | 5, 6, 7 |
| `local-pdf` | `direct` | 3/3 | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 61, 61, 61 | 8, 8, 5 |
| `local-pdf` | `legacy` | 3/3 | 0, 0, 0 | 0, 0, 0 | 0, 0, 1 | 1, 1, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 61, 61, 198 | 8, 7, 6 |
| `multi-url` | `direct` | 3/3 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 2, 2, 2 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 6, 6, 6 |
| `multi-url` | `legacy` | 3/3 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 2, 2, 4 | 0, 0, 1 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 60, 247, 651 | 5, 5, 13 |
| `large-page` | `direct` | 3/3 | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 1, 1, 1 | 1, 1, 1 | 4264, 4264, 4264 | 6, 6, 7 |
| `large-page` | `legacy` | 3/3 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 1, 3, 1 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 51271, 1256, 1058 | 15, 23, 15 |

Decision: adopt the direct `read_webpage` tool. All deterministic checks pass
in both conditions. In `direct`, every `docs-page` trial chose `read_webpage`
with one call and 2,728 characters; every `large-page` trial chose
`read_webpage`, saved the oversized output, and then followed the saved path
(six seconds per trial versus 15 seconds median in `legacy`). `json-api` used
one Code Mode `fetch()` call in every trial, so the removed deny allows normal
fetch. `shell_web` stayed 0 on every direct task. `local-pdf` used one
`read_webpage` call in every direct trial.

Raw rows: `~/.cache/opencode-webfetch-eval/results.jsonl`.
