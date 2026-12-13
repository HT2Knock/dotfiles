# Migration inventory

What each machine needs from the mise migration, and where every item now
lives. The Mac column is the remaining work; knockon is done.

## Sources

- knockon: `~/dotfiles` on branch `mise-refactor`, merged to `main` when the
  migration is accepted.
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

- Groups: `home` (93 files at the split, now more) and `linux` (76 files).
  `[bootstrap] dotfile_groups = ["home", "linux"]` in `config.linux.toml`.
- Neovim 0.13.0 from mise, `vim.pack` with 28 locked plugins, native `lsp/`
  with 14 servers, fzf-lua for every picker.
- Packages: 295 entries in `[bootstrap.packages]`, all installed. The three
  tools that `[tools]` owns (`neovim`, `lazygit`, `go`) are not declared.
- Skills: 26 personal skills linked into `~/.agents/skills` and
  `~/.config/opencode/skills` from `~/src/agent-skills`.
- `mise run doctor` passes.

## knockon, open

- `git history: 6 finding(s)` in `scripts/spam.sh`, from two commits. The file
  is gone from `HEAD`. A rewrite needs the user's decision, and the tokens need
  a rotation.
- `scripts/setup-system.sh`, `scripts/setup-backup.sh`,
  `scripts/format-backup-disk.sh`, and `arch_post_install.sh` still run pacman
  by hand. Move them to `[bootstrap.files]`, `[bootstrap.linux.systemd.units]`,
  and `[bootstrap.services]`.
- `packages/user-tools.txt` and `scripts/install-user-tools.sh` still install
  from webi and GitHub releases. Each entry needs a `[tools]` or a
  `[bootstrap.packages]` home.
- Two skills live only in `~/.config/opencode/skills` and not in the personal
  repository: `browser` and `verify-on-mac`.
- `fnox` is not installed and no secret has moved yet.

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
