# Migration inventory

What each machine needs from the mise migration, and where every item now
lives. Both machines run `main`. The design and the phase list are in
`docs/migration/design.md`; this file records the state per machine.

## Sources

- knockon: `~/dotfiles` on `main`.
- Mac: `~/dotfiles` on `main`, cloned fresh on 2026-12-13. The old stow clone is
  at `~/dotfiles.pre-mise` until it is deleted.
- Skills: `~/src/agent-skills` on both machines, at the same commit.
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

- Groups: `home` (87 files) and `linux` (78 files). `[bootstrap]
  dotfile_groups = ["home", "linux"]` in `config.linux.toml`.
- Neovim 0.13.0 from mise, `vim.pack` with 29 locked plugins, native `lsp/`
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
  commits reachable by SHA until it deletes them, so rotation is the fix that
  works whatever GitHub does.
- `opencode` lives once, from the official installer at `~/.opencode/bin`. The
  `pacman:opencode` declaration is gone; remove the package itself with
  `sudo pacman -Rns opencode`.
- `scripts/format-backup-disk.sh` and `scripts/setup-backup.sh` stay as scripts.
  They act on a disk that is plugged in later, and the format step confirms a
  wipe, so no config can declare them. Both now take restic from
  `[bootstrap.packages]` instead of installing it.
- `~/src/agent-skills/README.md` still says the clone must land at `~/.agents`,
  while both machines clone to `~/src/agent-skills`.

## Mac, done

- Fresh clone of `main` at `~/dotfiles`; the old stow clone is at
  `~/dotfiles.pre-mise`. Groups: `home` (87 links) and `macos` (5 links).
- Neovim 0.13.0 from mise with all 29 locked plugins.
- `~/.agents` moved to `~/src/agent-skills`, so both machines share one skills
  source. 33 skills link into `~/.agents/skills` and
  `~/.config/opencode/skills`.
- opencode 2.5.1: 5 MCP servers and 7 plugins load. The macOS-only entries live
  in `macos/.config/opencode/opencode.json`.
- AeroSpace, the macOS Ghostty values, and `zshenv-local`/`zsh-local` deploy
  from the `macos` group.
- `mise run doctor` passes.

## Mac, open

Phases 1 to 4 of `docs/migration/design.md` are the remaining work:

- Phase 1: `[bootstrap.packages]` for brew formulae and casks in
  `config.macos.toml`. Nothing is declared today, so `mise bootstrap` skips the
  packages section on the Mac. 212 formulae, 22 casks, 11 taps.
- Phase 2: the four dotfiles-local skills (`browse`, `firecrawl-local`,
  `m365-connector`, `teams-browser`) live only in `~/dotfiles.pre-mise`.
  `browse` and `firecrawl-local` are shared and go to `~/src/agent-skills`;
  `m365-connector` and `teams-browser` are work only and go to
  `~/src/work-skills` with a host-only `config.work.toml`.
- Phase 3: `~/.config/age/keys.txt` is absent, so `fnox` cannot decrypt the
  secret values on the Mac. Copy the identity from knockon at mode `0600`.
- Phase 4: delete `~/dotfiles.pre-mise` and the backup tarball after doctor
  passes.
- Later: `~/.local/bin` still holds hand-built tools (`browse`, `rea`, `teams`,
  `plannotator`, and others) that no declaration owns; `verify-on-mac` and
  `wip-handoff` need a host argument instead of a hardcoded hostname.
