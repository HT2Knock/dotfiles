# Migration inventory

What each machine needs from the mise migration, and where every item now
lives. Both machines run `main`. The design and the phase list are in
`docs/migration/design.md`; this file records the state per machine.

## Sources

- knockon: `~/dotfiles` on `main`.
- Mac: `~/dotfiles` on `main`, cloned fresh on 2026-12-13; the old stow clone is
  deleted.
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
- Packages: 292 entries in `[bootstrap.packages]`, all installed. The tools that
  `[tools]` owns (`neovim`, `lazygit`, `go`, the LSP servers, the formatters,
  `atlassian-cli`, `gcx`) are not declared there.
- Skills: 32 declared in `[skills]` and linked into `~/.agents/skills` and
  `~/.config/opencode/skills` from `~/src/agent-skills`. The work-only skills
  (`atlassian-cli`, `gcx`) left the shared repository for the work workspace.
  After phases 1 to 4 the set is 34 declared, 35 linked with the fnox skill.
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
- `scripts/format-backup-disk.sh` and `scripts/setup-backup.sh` stay as scripts.
  They act on a disk that is plugged in later, and the format step confirms a
  wipe, so no config can declare them. Both take restic from
  `[bootstrap.packages]` instead of installing it.
- Remove the `fnm` and `stow` packages. The declarations are gone, but
  `paru -Rns fnm stow` needs a sudo prompt that the agent shell cannot answer.
- `vicinae` is not installed on knockon. The AUR package is `aur:vicinae-bin`;
  add it when the Linux desktop returns.

## Mac, done

- Fresh clone of `main` at `~/dotfiles`. Groups: `home` (87 links) and `macos`
  (7 links and 1 copy).
- Neovim 0.13.0 from mise with all 29 locked plugins.
- `~/.agents` moved to `~/src/agent-skills`, so both machines share one skills
  source. 35 shared skills link into `~/.agents/skills` and
  `~/.config/opencode/skills`, plus 3 work skills on the Mac. The 35 include the
  `fnox` skill that the fnox tool ships; the config declares 34.
- opencode 2.5.1 from the official installer at `~/.opencode/bin`: 5 MCP servers
  and 7 plugins load. The macOS-only entries live in
  `macos/.config/opencode/opencode.json`.
- `packages/user-tools.txt` owns opencode and browse on both machines. The Mac
  no longer runs the tap formula.
- AeroSpace, the macOS Ghostty values, and `zshenv-local`/`zsh-local` deploy
  from the `macos` group.
- Phase 1: `config.macos.toml` declares 215 Homebrew packages, 195 formulae and
  20 casks, one `macos-app:rex`, and 5 tap URLs.
  `mise bootstrap packages status --missing` exits 0 and `apply --dry-run`
  prints no install command. The `[tools]` owners are not
  declared twice. `sbx` and `neru` stay with Homebrew: their tap casks use DSL
  that mise does not implement, so status reported an error.
- Phase 1 leftovers, on purpose: 6 of the 11 installed taps are not declared
  (`docker/tap`, `goreleaser/tap`, `iina/mpv-iina`, `omar16100/atlassian-cli`,
  `rtk-ai/tap`, `y3owk1n/tap`), because no declared package needs them and mise
  taps a default GitHub tap on demand. `omar16100/atlassian-cli` serves a tool
  that `[tools]` owns.
- Phase 2: `browse` and `firecrawl-local` live in `~/src/agent-skills` at
  `117a9c8`; `m365-connector`, `teams-browser`, and `verify-remotely` live in a
  local-only git repository at `~/src/work-skills`.
  `~/.config/mise/config.work.toml` declares the three work skills, and
  `~/.config/mise/miserc.local.toml` selects the `work` environment. Both are
  host files, never committed. The old `browser` skill is deleted from the
  repository.
- Phase 3: `~/.config/age/keys.txt` is on the Mac at mode `0600`, the same
  identity as knockon. `fnox check` is healthy and `fnox get EXA_API_KEY`
  returns a value. `~/.config/opencode/ntfy.json` deploys with `mode = "fnox"`
  from the store, so one value serves both machines. The Mac held a different
  value before this and no copy of it remains.
- Phase 4: `~/dotfiles.pre-mise` and
  `~/dotfiles-backup-20261213-233858.tgz` are deleted; `~/dotfiles` is the only
  clone. The old clone's tree matched `main` except for the handoff plugin
  patch, which `main` already carries.
- Phase 5: `config.macos.toml` declares the Dock, keyboard, trackpad, and
  appearance values that the Mac already had. `mise bootstrap macos defaults
  status --missing` exits 0. The Dock icon size is a raw `46.0`, because macOS
  stores it as a real and the named key wants an integer. No launchd entry:
  every loaded third-party service belongs to a declared package (`tailscale`)
  or to an app that writes its own agent (`atuin`, `opentunnel`, `rex`,
  OneDrive, NinjaRMM). `mise run doctor-remote <host>` checks either machine
  from the other; it exits 255 when the host is unreachable.
- Phase 6: `verify-remotely` (renamed from `verify-on-mac`) takes the host as an
  argument and defaults to `macbook`. It lives in `~/src/work-skills` as a work
  skill, and its repo table uses the current paths. `wip-handoff` names a source
  host and a target host, and puts neither in the handoff document.
- The plaintext `~/.zshenv.local` is gone on both machines. `fnox` is the only
  source for `EXA_API_KEY`, and `mise run doctor` fails if the file returns.
- Homebrew, fnm, and Mason no longer own a tool that `[tools]` owns. The mise
  shims are first in an interactive login shell. `fzf` and `node` stay as
  Homebrew dependencies; the shims win.
- The work values left `home/`: `gh-dash` moved to `macos/`, the git work
  include and allowed email live in `~/.config/git/local.gitconfig`, and the
  blocked-repo list lives in `~/.config/opencode/blocked-repos`.
- Rex 1.0.1 (snapshot 2389) is a `macos-app:rex` entry in `config.macos.toml`
  with a pinned URL and sha256. It is the only `/Applications` app that mise
  owns; every other app stays with the App Store, its vendor, or the MDM.
- `rea` is `npm:rea-agents` 7.1.0 and `opentunnel` is `cargo:opentunnel-cli`
  0.7.0, both in the shared `[tools]`. The stale copies are gone: the fnm
  global `rea-agents` and `~/.local/bin/rea` on the Mac, and the
  `~/.cargo/bin/opentunnel` 0.6.2 on knockon. The Mac's opencode
  `reverse_engineer` server runs `~/.local/share/mise/shims/rea`. The Mac's
  opentunnel launchd agent was rewritten by `opentunnel up` and now runs the
  installed 0.7.0 binary.
- `teams` is a symlink to the work skill script
  `~/src/work-skills/skills/teams-browser/scripts/teams.mjs`. The migration
  left it pointing at the deleted clone, so it was re-linked by hand.
- `plannotator` stays installed on both machines and is not declared; it is no
  longer used.
- vicinae 0.31.0 is `brew-cask:vicinae`. The `macos` group links `config.json`
  and copies `settings.json`. The keybinds from the old Mac branch are back:
  `alt+d` toggles the launcher, `alt+e` opens emoji search, and `alt+c` opens
  clipboard history.
- Notes: `~/JT-notes` on both machines. The Mac clone moved from
  `~/Documents/T2Knock/JT-notes`, and the Obsidian vault entry follows it.
  `NOTES_DIR` in `.zshenv` holds the path once, and `lua/config/notes.lua` reads
  it with a fallback, so the obsidian workspace and the `harper-ls` gate agree.
- `mise run doctor` passes.

## Mac, open

- Tools with no declaration that stay local for now: `k6-mcp` (a custom k6
  build, Mac only), `plannotator` (unused), and the rest of the `~/.local/bin`
  set that differs between machines: the uv tools (`browser-use`,
  `headroom-ai`, `holehe` on the Mac; `mycli`, `pgcli`, `rendercv` on knockon),
  `herdr`, `log`, `ntfy`, `node_exporter`, `coderabbit`, and `claude`. None
  was in the migration scope; each needs its own owner decision.

