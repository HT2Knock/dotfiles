# Dotfiles Repository - Agent Guidelines

This repository holds personal configuration files in three dotfile groups, deployed
with `mise dot`. `mise` also owns the shared toolchain and the bootstrap steps.

## Instruction precedence

Apply every relevant instruction file. If two instructions conflict, resolve them
in this order:

1. Explicit instructions from the user.
2. The nearest app `AGENTS.md`, for example `home/.config/nvim/AGENTS.md` or
   `home/.config/opencode/AGENTS.md`.
3. This file.

This file holds shared rules only. Put app-specific rules in that app's `AGENTS.md`,
next to the code they govern.

## Repository structure

- `home/` — the shared group. Deploys to `~` on every machine.
- `linux/` — the Linux group. Deploys to `~` on Linux only.
- `macos/` — the macOS group. Deploys to `~` on macOS only.
- `home/.config/mise/` — the mise config. `config.toml` is shared;
  `config.linux.toml` and `config.macos.toml` hold OS values. `config.work.toml`
  holds work values. `config.local.toml` is host-only and never committed.
- `scripts/` — utility shell scripts.
- `fonts/`, `assets/` — fonts, images, themes, and agent snippets.
- `arch_post_install.sh` — Arch Linux setup script, moving to `[bootstrap]`.
- `.gitignore` — the Git ignore list. This file is authoritative.

Run `ls` for the current list. The directories are the source of truth; this map is
an overview only.

## Deploying configurations (mise dot)

Each group is a directory tree. `home/.config/nvim/init.lua` deploys to
`~/.config/nvim/init.lua` as a symlink. `manifest = "git"` deploys only files in the
Git index, so stage a new file before you apply.

```bash
# Show what mise would change, without changing it
mise dot diff

# Apply the selected groups for this machine
mise dot apply

# Apply and remove links for files that left the repository
mise dot apply --prune

# Show the state of every entry
mise dot status
```

The group list is `[bootstrap] dotfile_groups` in `home/.config/mise/config.toml`.
`config.linux.toml` and `config.macos.toml` replace that list, so they name every
group their machine needs.

## Bootstrap and tools

```bash
mise install --locked          # install [tools] from mise.lock
mise bootstrap --dry-run       # show every configured bootstrap step
mise bootstrap status --missing
mise bootstrap                 # apply packages, files, services, dotfiles, tools
mise lock -p linux-x64,macos-arm64
```

- `[tools]` owns Neovim, the language servers, the formatters, and the CLI tools.
  Do not install those with the OS package manager.
- `[bootstrap.packages]` owns everything else, with `pacman:` and `aur:` on Linux and
  `brew:` and `brew-cask:` on macOS.
- Commit `mise.lock`. It must cover `linux-x64` and `macos-arm64`.
- Never commit a secret. Use `fnox`: the encrypted value lives in
  `home/.config/fnox/config.toml`, and the age identity lives at
  `~/.config/age/keys.txt` with mode `0600`. A service reads its environment
  through `fnox exec`. Work values stay out of this repository.

## Verification by change type

Use the narrowest check that covers the change. Run it before you commit.

| Change | Check |
| --- | --- |
| Neovim Lua (`home/.config/nvim/**/*.lua`) | `cd home/.config/nvim && stylua --check .` |
| Neovim config load | `nvim --headless +'checkhealth' +qa` |
| LSP config (`home/.config/nvim/lsp/*.lua`) | `nvim --headless +'lua vim.lsp.enable({"lua_ls", "gopls"})' +qa` |
| Single Lua file syntax | `luac -p <file>` |
| Shell scripts (`scripts/*.sh`, `arch_post_install.sh`) | `bash -n <file>`, then `shellcheck <file>` when installed |
| Zsh (`home/.config/zsh/**`) | `zsh -i -c 'echo "Zsh config OK"'` |
| tmux (`home/.config/tmux/tmux.conf`) | `tmux -f home/.config/tmux/tmux.conf start-server \; kill-server` |
| JSON | `python3 -m json.tool <file> > /dev/null` |
| YAML | `python3 -m yaml <file> 2>/dev/null` or `yamllint <file>` |
| TOML | `mise fmt --check <file>` |
| mise config or groups | `mise dot diff`, then `mise dot status` |
| A new dotfile | `git add <file>`, `mise dot diff`, `mise dot apply` |
| Hyprland, Waybar, swaync, Ghostty, themes | Reload the running application and check it visually. No headless check exists. |

## Generated artifacts

`~/.config/<app>/<file>` is a symlink that `mise dot` generates from this repository.
The file in the repository is the source of truth.

- Edit the file in the repository. Do not edit through the symlink with a tool that
  replaces the file, because replacement breaks the link.
- Re-apply after a move, a rename, or a new file: `mise dot apply --prune`.
- Do not copy files into `~/.config` by hand. Copies drift from the repository.
- Runtime state belongs in the live directory, not in the repository. See
  `.gitignore` for the list.

## Code style

### Shell scripts (Bash and Zsh)

```bash
#!/usr/bin/env bash
set -euo pipefail
```

- Variables and functions: `snake_case`. Constants: `SCREAMING_SNAKE_CASE`.
- Declare local variables with `local`.
- Quote all variable expansions: `"$var"`.
- Use `readonly` for constants.
- Check command success with `if` or `||`.

```bash
#!/usr/bin/env bash
set -euo pipefail

readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly LOG_FILE="$HOME/install.log"

log() {
    local level="$1"
    shift
    echo "[$level] $*" >> "$LOG_FILE"
}
```

### Lua (Neovim configuration)

`home/.config/nvim/AGENTS.md` owns the detailed Lua rules. Key points:

- Format with stylua, configured in `home/.config/nvim/.stylua.toml`.
- Indent with 2 spaces, column width 160, single quotes.
- Functions and variables: `snake_case`. Constants: `SCREAMING_SNAKE_CASE`.
- Add LuaLS annotations, for example `---@type vim.lsp.Config`.

### Configuration files

- JSON: 2-space indent. Validate with `python3 -m json.tool`.
- YAML: 2-space indent, no tabs. Validate with `yamllint`.
- TOML: inline tables for short data, section headers for groups.

### Zsh configuration

- `.zshrc` is the entry point.
- `zsh-aliases` holds aliases, `zsh-exports` holds environment variables, and
  `zsh-functions` holds functions.
- Aliases: lowercase and descriptive. Exports: uppercase. Functions: `snake_case`.

## Hard prohibitions

- Never run `mise dot apply` without `mise dot diff` first when the change adds,
  moves, removes, or renames links.
- Never run `git add -A`, `git add .`, `git reset --hard`, `git clean -fd`, or
  `git stash`. These commands destroy uncommitted work.
- Never commit API keys, tokens, or passwords. See `.gitignore`.
- Never commit work configuration to this repository.
- Never hand-edit a generated file when its generator or source exists.
- Never use `#!/bin/bash`. Use `#!/usr/bin/env bash` for portability.

## Git

- Stage explicit paths: `git add <path1> <path2>`.
- Run `git status` before each commit and confirm that only your files are staged.
- Keep one logical change per commit, with a short message.
- Run `scripts/comment-count.sh` before a commit. It fails when the comment count
  rises. Raise `.comment-ratchet` with `--write` only when the new comment holds
  a reason, and say why in the commit message.

## Plugins

- Neovim: `vim.pack`, in `home/.config/nvim/lua/config/pack.lua`.
- Zsh: zinit, loaded in `home/.config/zsh/.zshrc`.
- tmux: TPM.
