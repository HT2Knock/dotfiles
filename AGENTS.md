# Dotfiles repository

Personal configuration for both machines, deployed with `mise dot`. `mise` also
owns the toolchain and the bootstrap steps.

## Instruction precedence

1. Explicit instructions from the user.
2. The nearest app `AGENTS.md`.
3. This file.

This file holds shared rules only. Put app rules next to the code they govern.

## Repository structure

- `home/` — shared group; deploys to `~` on every machine.
- `linux/`, `macos/` — OS groups; deploy to `~` on that OS only.
- `home/.config/mise/` — `config.toml` is shared, `config.<os>.toml` holds OS
  values, `config.local.toml` is host-only and never committed.
- `scripts/` — utility scripts.
- `fonts/`, `assets/` — fonts, images, themes, and agent snippets.
- `arch_post_install.sh` — installs base packages, paru, and mise on a new Arch
  machine.
- `.gitignore` — the authoritative ignore list.

## Deploying (mise dot)

`home/.config/nvim/init.lua` deploys to `~/.config/nvim/init.lua`. Groups use
`manifest = "git"`, so stage a new file before you apply.

- `mise dot diff` — preview.
- `mise dot apply` — apply this machine's groups.
- `mise dot apply --prune` — also remove links for files that left the repository.
- `mise dot status` — the state of every entry.

`[bootstrap] dotfile_groups` in `config.toml` is the list. `config.<os>.toml`
replaces it, so it must name every group the machine needs.

## Bootstrap and tools

```bash
mise install --locked          # [tools] from mise.lock
mise bootstrap --dry-run       # every configured bootstrap step
mise bootstrap status --missing
mise bootstrap                 # packages, files, services, dotfiles, tools
mise lock -p linux-x64,macos-arm64
```

- `[tools]` owns the toolchain: Neovim, the language servers, the formatters,
  and the CLI tools.
- `[bootstrap.packages]` owns the rest: `pacman:` and `aur:` on Linux, `brew:`
  and `brew-cask:` on macOS. After an edit, run
  `mise bootstrap packages status`, then `mise bootstrap packages apply`.
- Commit `mise.lock`; it must cover `linux-x64` and `macos-arm64`.
- Secrets live in `fnox`: the encrypted value in
  `home/.config/fnox/config.toml`, the age identity at
  `~/.config/age/keys.txt` with mode `0600`. A service reads its environment
  through `fnox exec`.

## Linux packages

- Run package commands one at a time. A second pacman process fails on the
  database lock.
- The agent shell has no TTY. Pass `--noconfirm` to paru, so pacman
  confirmation prompts do not block.
- Use `paru -Syu` for an upgrade. `paru -Sy` or `pacman -Sy` alone starts a
  partial upgrade, which breaks an Arch system.
- Set the shell timeout to at least 1800000 ms for `paru` and `makepkg`. The
  password dialog and a build take longer than the 120 s default.
- The paru elevation path is `/usr/local/bin/sudo-gui`. Read the password
  dialog before you approve it.

## Verification by change type

Use the narrowest check that covers the change, before you commit.

| Change | Check |
| --- | --- |
| Neovim Lua (`home/.config/nvim/**/*.lua`) | `cd home/.config/nvim && stylua --check .` |
| Neovim config load | `nvim --headless +'checkhealth' +qa` |
| LSP config (`home/.config/nvim/lsp/*.lua`) | `nvim --headless +'lua vim.lsp.enable({"lua_ls", "gopls"})' +qa` |
| Single Lua file syntax | `luac -p <file>` |
| Shell scripts (`scripts/*.sh`, `arch_post_install.sh`) | `bash -n <file>`, then `shellcheck <file>` |
| Zsh (`home/.config/zsh/**`) | `zsh -i -c 'echo "Zsh config OK"'` |
| tmux (`home/.config/tmux/tmux.conf`) | `tmux -f home/.config/tmux/tmux.conf start-server \; kill-server` |
| JSON | `python3 -m json.tool <file> > /dev/null` |
| YAML | `python3 -c "import yaml,sys; yaml.safe_load(open(sys.argv[1]))" <file>` |
| TOML | `cd ~ && mise fmt --check` |
| mise config, packages, or skills | `mise bootstrap packages status`, then `mise dot diff` |
| A new dotfile | `git add <file>`, then `mise dot diff` and `mise dot apply` |
| Hyprland, Waybar, swaync, Ghostty, themes | Reload the app and check it visually. No headless check exists. |

## Generated artifacts

`~/.config/<app>/<file>` is a symlink that `mise dot` generates. The file in
this repository is the source of truth.

- Edit the file here. A tool that replaces the file through the symlink breaks
  the link.
- Re-apply after a move, a rename, or a new file: `mise dot apply --prune`.
- Runtime state lives in the live directory, never here; `.gitignore` lists it.

## Code style

### Shell

```bash
#!/usr/bin/env bash
set -euo pipefail
```

- Functions and variables: `snake_case`; constants: `SCREAMING_SNAKE_CASE` with
  `readonly`.
- Declare locals with `local`, quote every expansion, and check success with
  `if` or `||`.

### Lua

`home/.config/nvim/AGENTS.md` owns the Lua rules.

### Configuration files

- JSON: 2-space indent.
- YAML: 2-space indent, no tabs.
- TOML: inline tables for short data, section headers for groups.

### Zsh

- `.zshrc` is the entry point; `zsh-aliases`, `zsh-exports`, and `zsh-functions`
  hold the rest.
- Aliases: lowercase and descriptive; exports: uppercase; functions: `snake_case`.

## Hard prohibitions

- Run `mise dot diff` before `mise dot apply` when a change adds, moves, removes,
  or renames links.
- Stage explicit paths. `git add -A`, `git add .`, `git reset --hard`,
  `git clean -fd`, and `git stash` destroy uncommitted work.
- Keep API keys, tokens, passwords, and work configuration out of this
  repository. See `.gitignore`.
- Edit a generated file through its generator or source.
- Use `#!/usr/bin/env bash`, never `#!/bin/bash`.

## Git

- Run `git status` before each commit and confirm that only your files are
  staged.
- Keep one logical change per commit, with a short message.
- Run `scripts/comment-count.sh` before a commit. It fails when the comment count
  rises. Raise `.comment-ratchet` with `--write` only when the new comment holds
  a reason, and say why in the commit message.

## Plugins

- Neovim: `vim.pack`, in `home/.config/nvim/lua/config/pack.lua`.
- Zsh: zinit, in `home/.config/zsh/.zshrc`.
- tmux: TPM.
