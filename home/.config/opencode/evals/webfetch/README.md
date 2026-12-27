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
- `webfetch`: direct `webfetch` tool calls (`out_chars` sums their output).
- `tools_webfetch`: calls to `tools.webfetch` inside `execute`.
- `execute_fetch`: `execute` calls whose code calls global `fetch()`.
- `shell_web`: shell calls with `curl`, `wget`, or `firecrawl-local`.
- `read_pdf`: `read` calls for `fixture.pdf`.
- `first`: first-request input plus cache-read token count.
- `secs`, `rc`, and the condition probe description.

The eval is a pilot for four tasks. Report the raw counts per task, not an
average over all tasks.
