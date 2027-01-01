# Onboarding: the mise-managed setup

This repository is the source of truth for both machines: knockon (Arch Linux)
and the Mac (macOS). `mise` owns the toolchain, packages, services, dotfiles,
and skills. `fnox` owns the secrets.

Read `AGENTS.md` for the working rules. Read `docs/migration/design.md` for the
design and `docs/migration/inventory.md` for the current state of each machine.

## What changed from Stow

- The repository is still `~/dotfiles` on both machines, on `main`.
- Stow is gone. There is no `.stow-local-ignore` and no `.config` package.
- Files live in three groups:
  - `home/` deploys to `~` on every machine.
  - `linux/` deploys to `~` on Linux only.
  - `macos/` deploys to `~` on macOS only.
- A group uses `manifest = "git"`. Stage a new file with `git add` before you
  run `mise dot apply`.
- `mise` also owns the tools, system packages, services, and skills.
- Secrets moved to `fnox`. The encrypted store is
  `home/.config/fnox/config.toml`. The age identity is
  `~/.config/age/keys.txt` with mode `0600`.
- Runtime state stays in the live directory, not in this repository.
- `mise run doctor` is the health check. It fails on drift.

## Where things live

| Area | Source | Commands |
| --- | --- | --- |
| Shared dotfiles | `home/` | `mise dot status`, `mise dot diff` |
| Linux dotfiles | `linux/` | same |
| macOS dotfiles | `macos/` | same |
| Tools and versions | `home/.config/mise/config.toml`, `mise.lock` | `mise ls`, `mise install --locked` |
| Linux packages | `home/.config/mise/config.linux.toml` | `mise bootstrap packages status`, `mise bootstrap packages apply` |
| macOS packages and defaults | `home/.config/mise/config.macos.toml` | same |
| System files and services | `[bootstrap.*]` in the OS config | `mise bootstrap status`, `mise bootstrap` |
| Shared skills | `~/src/agent-skills`, entries in `config.toml` | `mise skills ls`, `mise skills sync --global` |
| Workspace skills | workspace `.agents/skills`, for example `~/work/airrlabs/adam/.agents/skills` | `ls`, discovered per project |
| OpenCode plugin tools | `home/.config/opencode/plugins`, config in `opencode.jsonc` | plugin `bun test`, `mise dot diff` |
| Secrets | `fnox` | `fnox check`, `fnox get <KEY>` |
| Host-only values | `~/.config/mise/config.local.toml` (never committed) | `mise` reads it automatically |
| Utility scripts | `scripts/` | run from `~/dotfiles/scripts` or a service |

### Dotfile modes

Most files in a group are individual symlinks (`symlink-each`).

- `~/.config/nvim` is one symlinked directory (`mode = "symlink"`). Neovim
  writes `nvim-pack-lock.json` and spell files in it.
- `~/.config/opencode/cli.json` uses `mode = "copy"`. OpenCode replaces this
  file when it saves a setting. Run `mise dot add ~/.config/opencode/cli.json`
  to send an edit back to the repository.
- `~/.config/vicinae/settings.json` also uses `mode = "copy"`. Run
  `mise dot add ~/.config/vicinae/settings.json` after the GUI changes it.
- `~/.config/opencode/ntfy.json` uses `mode = "fnox"`. `mise dot apply` writes
  it from the secret store at mode `0600`.

## Daily commands

Run these from `~/dotfiles`.

```bash
git pull --ff-only origin main
mise run doctor
```

Update this machine after a pull:

```bash
mise dot diff
mise dot apply
```

Use `--prune` after a file moves or leaves the repository:

```bash
mise dot diff
mise dot apply --prune
```

Check a machine from the other machine:

```bash
mise run doctor-remote knockon    # from the Mac
mise run doctor-remote macbook    # from knockon, if the ssh alias exists
```

Useful checks:

```bash
mise bootstrap --dry-run
mise bootstrap status
mise bootstrap packages status --missing
mise skills ls
fnox check
fnox get EXA_API_KEY >/dev/null
```

## Common tasks

### Add or change a dotfile

1. Put the file in the correct group: `home/`, `linux/`, or `macos/`.
2. For a new file, stage it with `git add <path>`.
3. Run `mise dot diff`, then `mise dot apply`.
4. Run `mise run doctor`.
5. Commit, push, and pull on the other machine.

If a tool wrote a live copy, use `mise dot add <target>` instead of copying the
file by hand. Review the diff before you commit.

### Add a tool

Add the tool to `[tools]` in `home/.config/mise/config.toml`, then update the
lockfile for both platforms:

```bash
mise lock -p linux-x64,macos-arm64
git add home/.config/mise/config.toml home/.config/mise/mise.lock
```

Do not also list the same tool in `[bootstrap.packages]`. A tool has one owner.

### Add a package or a service

Edit the OS config file:

- Linux: `home/.config/mise/config.linux.toml`
- macOS: `home/.config/mise/config.macos.toml`

Run `mise bootstrap packages status --missing`, then
`mise bootstrap packages apply`. For services and files, run
`mise bootstrap status`, then `mise bootstrap`.

### Add a skill

For a shared skill, put it in `~/src/agent-skills/skills/<name>` and add an
entry in `home/.config/mise/config.toml`:

```toml
[skills.<name>]
source = "path:src/agent-skills/skills/<name>"
```

Then run `mise skills sync --global`. Workspace-specific skills live in the
workspace that uses them, such as
`~/work/airrlabs/adam/.agents/skills/`, and need no mise entry. A user-invoked
skill sets `metadata.opencode/autoinvoke: false` and still loads with
`@skill-id`.

### Change a secret

Use `fnox` and keep the plaintext out of the repository. The encrypted entry
lives in `home/.config/fnox/config.toml`. Run `fnox check`. If a program reads a
secret file, declare it with `mode = "fnox"` and run `mise dot apply`.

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
| OpenCode plugin (`home/.config/opencode/plugins/*.js`) | `cd home/.config/opencode/plugins && bun test` |
| `webfetch` tool or eval | `cd home/.config/opencode/evals/webfetch && EVAL_CONDITION=direct ./run.sh` |
| Handoff read budget eval | `cd home/.config/opencode/evals/handoff-budget && EVAL_TRIALS=1 ./run.sh bounded` |
| Hyprland, Waybar, swaync, Ghostty, themes | Reload the app and check it visually. No headless check exists. |

## Rules that prevent drift

- Edit the file in the repository. Do not replace a symlink target through the
  live path.
- Do not copy files into `~/.config` by hand.
- Stage explicit paths. Do not use `git add -A` or `git add .`.
- Run `mise dot diff` before `mise dot apply` when links move, appear, or leave.
- Run `scripts/comment-count.sh` before a commit. Comments need a reason; the
  count must not rise without updating `.comment-ratchet`.
- Keep secrets and work values out of git. `mise run doctor` checks the tree and
  the history with `gitleaks`.
- Keep one logical change per commit.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `doctor` reports bootstrap drift | `mise bootstrap status`, then `mise bootstrap` |
| `doctor` reports dotfiles drift | `mise dot diff`, then `mise dot apply` |
| A copied config changed in the app | `mise dot add <target>`, review, commit |
| A skill link is missing | `mise skills sync --global`, then `mise skills ls` |
| Linux service failed | `systemctl --user status <unit>`, `journalctl --user -u <unit>` |
| Workout or opencode service failed | `mise run doctor`; it checks `opencode.service`, both routine timers, and `workout-coach.service` |
| AeroSpace prints a config warning | `aerospace reload-config --no-gui --dry-run --warnings-as-errors` |
| Secrets fail to decrypt | Check `~/.config/age/keys.txt` mode `0600`, then run `fnox check` |

The AeroSpace config is at `macos/.config/aerospace/aerospace.toml` and uses
`config-version = 2`. Reload it with `aerospace reload-config --no-gui`.

## Current snapshot

- Both machines track `main` in `~/dotfiles`.
- Shared group: 87 files. Linux group: 78 files. macOS group: 7 links and 1
  copy (the Vicinae settings copy).
- Shared skills: 26 declared, 27 linked with the `fnox` skill. Both machines
  use the same set.
- OpenCode uses the `read_webpage` direct plugin tool for clean markdown and
  local documents. It runs `firecrawl-local`, removes the built-in `webfetch`
  tool, and saves oversized output to a temp file with a bounded preview. The
  `webfetch` permission is allowed, so Code Mode `fetch()` and shell `curl`
  still work. The plugin is `home/.config/opencode/plugins/webfetch.js`.
- The Linux services `opencode.service`, `workout-coach.timer`, and
  `tet-100.timer` are covered by `mise run doctor`.
- The remaining open items are in
  `docs/migration/inventory.md` and in the handoff store.
