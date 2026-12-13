# Migration inventory

What each machine needs from the mise migration, and where every item now
lives. The Mac column is the remaining work; knockon is done.

## Sources

- knockon: `~/dotfiles` on `main`.
- Mac: `~/dotfiles`, branch `main`, with the Neovim work on `mac-dotfile` until
  the branch is merged and archived.
- Skills: `~/src/agent-skills` on knockon, `~/.agents` on the Mac. The Mac is
  the source of truth.
- Package lists: `packages/repo.txt` and `packages/aur.txt` before the
  migration. `[bootstrap.packages]` after it.

## Targets

| Item | Target | Owner |
| --- | --- | --- |
| Shared dotfiles | `home/` group | mise dot |
| Linux-only dotfiles | `linux/` group | mise dot |
| macOS-only dotfiles | `macos/` group | mise dot |
| Neovim, LSP servers, formatters, CLI tools | `[tools]` | mise |
| System packages | `[bootstrap.packages]` | mise bootstrap |
| System services and units | `[bootstrap.linux.systemd.units]`, `[bootstrap.macos.launchd]` | mise bootstrap |
| Agent skills, shared | `[skills]` from `~/src/agent-skills` | mise skills |
| Agent skills, work only | `config.work.toml` with a private source | mise skills |
| Secrets | `fnox.toml` with an age provider | fnox |
| Host-only values | `config.local.toml`, never committed | mise |

## knockon, done

- Groups: `home` (109 files) and `linux` (76 files). `[bootstrap]
  dotfile_groups = ["home", "linux"]` in `config.linux.toml`.
- Neovim 0.13.0 from mise, `vim.pack` with 28 locked plugins, native `lsp/`
  with 14 servers, fzf-lua for every picker.
- Packages: 295 entries in `[bootstrap.packages]`, all installed. The tools that
  `[tools]` owns (`neovim`, `lazygit`, `go`, the LSP servers, the formatters,
  `atlassian-cli`, `gcx`) are not declared there.
- Skills: 32 declared in `[skills]` and linked into `~/.agents/skills` and
  `~/.config/opencode/skills` from `~/src/agent-skills`. The work-only skills
  (`atlassian-cli`, `gcx`) left the shared repository for the work workspace.
- Secrets: `~/.secrets/opencode-env.zsh` is gone. The values live in
  `home/.config/fnox/config.toml`, encrypted to an age identity at
  `~/.config/age/keys.txt` with mode `0600`. `opencode.service` starts through
  `fnox exec`, and the interactive shell loads the values from `.zshrc`.
- System state that the sections cannot declare: `[tasks.bootstrap]` creates the
  snapper root configuration when it is absent, tunes it, and adds `.snapshots`
  to the plocate prune list. The snapshot and scrub timers are declared in
  `[bootstrap.services]`, and the zram drop-in in `[bootstrap.files]`.
  `scripts/setup-system.sh` is deleted.
- `arch_post_install.sh` installs only the base packages, paru, and mise. The
  first bootstrap deploys the dotfiles, the second applies the declaration.
- `packages/user-tools.txt` holds only the two programs with an interactive
  installer: `opencode` and `browse`. `scripts/install-user-tools.sh` keeps the
  `official:` handler and nothing else.
- `~/.config/opencode/cli.json` deploys with `mode = "copy"`, because OpenCode
  replaces the file when it saves a setting. `mise dot add` sends an edit back.
- `mise run doctor` passes.

## knockon, open

- Rotate the work API tokens that the removed `scripts/spam.sh` carried. History
  was rewritten with `git filter-repo` on 2026-12-13, every ref and tag was
  force-pushed, and `gitleaks git` now reports no finding. GitHub keeps the old
  objects reachable by SHA until it collects them, so the rotation is the fix
  that does not depend on the host.
- Every other clone still has the old history. The Mac must fetch the rewritten
  refs or clone again before it pushes.
- `opencode` lives once, from the official installer at `~/.opencode/bin`. The
  `pacman:opencode` declaration is gone; remove the package itself with
  `sudo pacman -Rns opencode`.
- `scripts/format-backup-disk.sh` and `scripts/setup-backup.sh` stay as scripts.
  They act on a disk that is plugged in later, and the format step confirms a
  wipe, so no config can declare them. Both now take restic from
  `[bootstrap.packages]` instead of installing it.
- `opencode` exists twice: `pacman:opencode` from `[bootstrap.packages]` and the
  official installer at `~/.opencode/bin`. The service and the shell run the
  newer official build. Keep one of them.
- `~/src/agent-skills/README.md` still says the clone must land at `~/.agents`,
  while knockon clones to `~/src/agent-skills`.

## Mac, open

- Branch `mac-dotfile` holds newer Neovim work. Merge it after the native
  rewrite, because that rewrite replaced the plugin layer.
- Install mise, then `mise bootstrap` for brew, casks, macOS defaults, and
  LaunchAgents.
- Move `~/.agents` to `~/src/agent-skills`, push the newer skills, then
  `mise skills sync --global`.
- Classify the work-only skills (`m365-connector`, `teams-browser`) into a
  private work source.
- Inventory `~/.local/bin` and the three extra OpenCode plugins
  (`block-repo-instructions`, `strip-mcp-instructions`, `strip-no-chaining`).
- `verify-on-mac` and `wip-handoff` need a host argument instead of a
  hardcoded hostname.
