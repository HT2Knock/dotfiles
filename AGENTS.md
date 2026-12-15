# Dotfiles repository

Personal configuration for both machines. `mise` owns the toolchain, packages,
services, skills, and dotfiles. `fnox` owns secrets.

Precedence: user instructions, then the nearest app `AGENTS.md`, then this file.

Layout, deploy and bootstrap commands, packages, and troubleshooting:
`docs/onboarding.md`. Verification checks by change type:
`docs/onboarding.md#verification-by-change-type`. Read
`docs/migration/design.md` and `docs/migration/inventory.md` only for migration
work.

## Rules

- Edit repository files, not live symlink targets, then run `mise dot diff` and
  `mise dot apply`. Add `--prune` when a link moves or leaves.
- Stage a new file with `git add` before `mise dot apply`.
- Stage explicit paths. Never run `git add -A`, `git add .`, `git reset --hard`,
  `git clean -fd`, or `git stash`.
- Keep API keys, tokens, passwords, and work values out of this repository.
- `config.<os>.toml` replaces shared `[bootstrap] dotfile_groups`, so it must
  name every group the machine needs.
- Run `scripts/comment-count.sh` before a commit. Raise `.comment-ratchet` only
  when the new comment holds a reason.
- Run `git status` before each commit and confirm that only your files are
  staged. Keep one logical change per commit.
- Linux package rules: `docs/onboarding.md#linux-packages`.

## Code style

- Shell: `#!/usr/bin/env bash`, `set -euo pipefail`, `snake_case` functions and
  variables, `SCREAMING_SNAKE_CASE` constants with `readonly`, `local` for
  locals, quoted expansions.
- Lua rules: `home/.config/nvim/AGENTS.md`.
- JSON and YAML use 2-space indent. TOML uses inline tables for short data and
  section headers for groups.
- Zsh: `.zshrc` loads `zsh-aliases`, `zsh-exports`, and `zsh-functions`.
- Use Simplified Technical English in docs and agent files.
