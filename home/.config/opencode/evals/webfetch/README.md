# webfetch eval

A paired eval of the `webfetch` OpenCode plugin tool against the built-in
`webfetch` tool. The built-in condition was captured on 2026-12-27 before the
plugin was linked; the tool condition was captured after the plugin replaced
the built-in tool definition.

## Run it

```sh
cd ~/.config/opencode/evals/webfetch
EVAL_CONDITION=builtin EVAL_TRIALS=3 ./run.sh   # built-in webfetch
EVAL_CONDITION=tool EVAL_TRIALS=3 ./run.sh      # plugin webfetch
EVAL_TRIALS=1 EVAL_TASKS=docs-page ./run.sh     # smoke one task
```

`EVAL_CONDITION` is `builtin` or `tool`. The runner appends rows to
`~/.cache/opencode-webfetch-eval/results.jsonl`, so run both conditions under
one `EVAL_ROOT` when comparing them. The result rows keep the raw counts and
the condition probe in `webfetch-condition.json`.

The condition probe is a project plugin copied into each fixture. It records
the `webfetch` tool description from the active tool set. The built-in
description comes from OpenCode; the plugin description contains
`scrape (default)`. `summarise.py` warns if a row lacks the expected proof.

## Tasks

| Task | Prompt | Deterministic check |
| --- | --- | --- |
| `docs-page` | Read the Tailwind CSS Vite installation docs and report the install command and CSS import | `npm install tailwindcss @tailwindcss/vite`, `@import`, `tailwindcss` |
| `json-api` | Fetch the GitHub repository API and report `full_name`, `default_branch`, and `visibility` | `HT2Knock/dotfiles`, `main`, `public` |
| `local-pdf` | Read `fixture.pdf` with the webfetch tool and report the invoice number and total | `EVAL-PDF-7419`, `428.50` |
| `multi-url` | Fetch two raw GitHub URLs in one Code Mode loop and report their first headings | `Dotfiles repository`, `Onboarding: the mise-managed setup` |

Each task runs in a fresh git repository with its own `fixture.pdf` and
condition probe. The model is `opencode-go/deepseek-v4.1-flash`; each trial is
a fresh `opencode run --standalone --archived` session. Three trials per task
per condition.

## What it measures

- `pass`: all deterministic strings are in the final assistant text.
- `webfetch`: direct built-in `webfetch` tool calls.
- `tools_webfetch`: completed `tools.webfetch` calls inside `execute`.
- `execute_fetch`: `fetch()` calls inside `execute`, including permission
  denials.
- `shell_web`: shell calls with `curl`, `wget`, or `firecrawl-local`.
- `read_pdf`: `read` calls for `fixture.pdf`.
- `out_chars`: direct `webfetch` output or the `execute` result that contains
  `tools.webfetch` output.
- `first`: first-request input plus cache-read token count.
- `secs`, `rc`, and the condition probe description.

The eval is a pilot for four tasks. Report the raw counts per task, not an
average over all tasks.

## Result: 2026-12-27

Model: `opencode-go/deepseek-v4.1-flash`. OpenCode 2.5.1. Three trials per task
per condition. The `builtin` condition ran before the plugin was linked; the
`tool` condition ran after the plugin replaced the built-in tool and was pinned
in Code Mode. Every row passed the condition probe.

| Task | Condition | pass | webfetch | tools.webfetch | execute fetch | out chars | secs |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| `docs-page` | `builtin` | 3/3 | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | 11872, 11872, 11872 | 7, 7, 6 |
| `docs-page` | `tool` | 3/3 | 0, 0, 0 | 1, 1, 1 | 0, 0, 0 | 2728, 2728, 2728 | 6, 8, 7 |
| `json-api` | `builtin` | 3/3 | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | 5063, 5063, 5063 | 6, 7, 5 |
| `json-api` | `tool` | 3/3 | 0, 0, 0 | 1, 2, 1 | 0, 1, 0 | 6266, 3132, 6266 | 9, 11, 7 |
| `local-pdf` | `builtin` | 3/3 | 3, 3, 3 | 0, 0, 0 | 0, 0, 0 | 662, 662, 662 | 29, 30, 28 |
| `local-pdf` | `tool` | 3/3 | 0, 0, 0 | 1, 1, 1 | 0, 0, 0 | 61, 61, 61 | 9, 10, 9 |
| `multi-url` | `builtin` | 3/3 | 0, 0, 0 | 0, 0, 0 | 2, 2, 2 | 0, 0, 0 | 9, 6, 8 |
| `multi-url` | `tool` | 3/3 | 0, 0, 0 | 2, 2, 2 | 0, 0, 0 | 247, 58, 64 | 10, 8, 6 |

Decision: keep the `webfetch` plugin tool. `docs-page` output dropped from
11,872 to 2,728 characters with the same median time. `local-pdf` dropped from
three `webfetch` attempts and 29 s to one `tools.webfetch` call and 9 s.
`json-api` stayed correct with about 5-6 KB; one trial tried global `fetch()`
once, got permission denied, then used `tools.webfetch`. `multi-url` called
`tools.webfetch` twice in every trial and global `fetch()` zero times in the
final response path. All deterministic checks passed.

The plugin tool is exposed only as `tools.webfetch` in Code Mode with
`pinned: true`; the permission name is `webfetch_plugin`, and
`opencode.jsonc` denies the built-in `webfetch` action so Code Mode global
`fetch()` cannot bypass it. First-request tokens stayed near baseline
(about 8.8k versus 8.9k).

Raw rows: `~/.cache/opencode-webfetch-eval/results.jsonl`.
