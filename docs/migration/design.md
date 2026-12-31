# Design: one dotfiles repository for every machine

This document is the design of record for the dotfiles migration. It states what
owns what, why the boundaries sit where they do, and the phases that finish the
work. `docs/migration/inventory.md` keeps the per-machine state.

## Goal

One repository, one branch, one command per machine:

```bash
mise bootstrap          # packages, files, services, dotfiles, tools
mise run doctor         # one line per area, non-zero on drift
```

Both machines must reach the same result from the same commit. A machine that
differs must show it in `mise bootstrap status`, not in an undocumented edit.

Success looks like this:

- `mise run doctor` passes on knockon and on the Mac.
- `mise dot diff` reports no difference on either machine.
- The clone is not needed outside `~/dotfiles`; no file is hand-copied.
- No secret and no work value is in the repository or its history.
- The Mac can be returned: deleting its local work files leaves a personal setup.

## Result

Every phase is done, and the finish condition passes on both machines:

- `mise run doctor` exits 0 on knockon and on the Mac.
- `mise dot diff` reports all files applied on both.
- `mise bootstrap packages status --missing` exits 0 on the Mac, and Rex is the
  only `/Applications` app that mise owns.
- `mise run doctor-remote <host>` checks either machine from the other.
- `fnox check` passes and `fnox get` returns a value on both.
- Knockon and the Mac run the same `main` and `~/src/agent-skills` commits.

## Principles

1. **The machine is declared, not scripted.** A value that a machine needs goes
   in a config file that `mise bootstrap` reads, not in a setup script. Scripts
   stay for the steps a config cannot declare: a confirmed disk wipe, an
   interactive installer, a root step that has no section.
2. **The OS is a group, not a branch.** Shared files live in `home/`, and each OS
   group adds or replaces only the files that differ. One branch keeps the two
   machines honest; two branches hide drift, as `mac-dotfile` proved.
3. **Work is a layer, not a fork.** Work skills, work MCP servers, and work
   identities are local files selected on the work machine. Quitting the job
   deletes files; it does not rewrite history.
4. **Secrets have one store.** `fnox` holds every value, encrypted to an age
   identity. The repository holds the encrypted file; `mode = "fnox"` writes a
   secret file to its target. No secret lives in a shell file, a config file, or
   a git object.
5. **Runtime state stays out of the repository.** A file that an application
   writes lives in `~/.config`, never in `~/dotfiles`. The repository is
   deployed as links, so an application that writes through a link writes into
   the repository; those files are declared with `copy` instead.
6. **The check is the contract.** Every phase ends with a command whose exit code
   decides. A phase that cannot be checked does not ship.

## Ownership

| Item | Owner | Mechanism | Where the value lives |
| --- | --- | --- | --- |
| Toolchain: Neovim, LSP servers, formatters, and CLI tools such as fzf, rg, lazygit, fnox, rea, and opentunnel | mise | `[tools]` + `mise.lock` | `home/.config/mise/config.toml` |
| System packages | mise bootstrap | `[bootstrap.packages]` with `pacman:`, `aur:`, `brew:`, `brew-cask:`, `macos-app:` | `config.linux.toml`, `config.macos.toml` |
| System services | mise bootstrap | `[bootstrap.services]`, `[bootstrap.linux.systemd]`, `[bootstrap.macos]` | the OS config file |
| macOS user preferences | mise bootstrap | `[bootstrap.settings.macos]` | `config.macos.toml` |
| Root steps with no section | mise tasks | `[tasks.bootstrap]` | `home/.config/mise/config.toml` |
| Dotfiles | mise dot | `symlink-each` per group, `symlink` for a directory, `copy` for a rewritten file, `fnox` for a secret file | `home/`, `linux/`, `macos/` |
| Agent skills, shared | mise skills | `[skills]` from `~/src/agent-skills` | `home/.config/mise/config.toml` |
| Agent skills, workspace only | workspace discovery | `.agents/skills` in the workspace | `~/work/airrlabs/adam/.agents/skills/` |
| Secrets | fnox | age provider, one identity per machine | `home/.config/fnox/config.toml` (encrypted), `~/.config/age/keys.txt` (host only) |
| Host-only values | mise | `config.local.toml`, never committed | `~/.config/mise/config.local.toml` |
| Programs with an interactive installer | shell script | `scripts/install-user-tools.sh` | `packages/user-tools.txt`: `opencode`, `browse` |

A tool has exactly one owner. A tool that mise installs is not in
`[bootstrap.packages]`, and a package that the OS ships is not in `[tools]`.

## Layout

```text
home/          deploys to ~ on every machine
  .config/nvim            symlinked as one directory (Neovim writes a lockfile)
  .config/opencode        symlink-each, opencode.jsonc shared
  .config/zsh             symlink-each, shared shell files
  .config/mise            config.toml, miserc.toml, mise.lock, OS and group files
  .zshenv                 PATH for the mise shims, then zshenv-local
linux/         deploys to ~ on Linux only
  .config/hypr, .config/waybar, ...   the desktop
  .config/zsh/zsh-local               ss, pacman, systemctl aliases
  .config/opencode/opencode.json      absolute paths for this host
macos/         deploys to ~ on macOS only
  .config/aerospace, .config/neru/scripts, ...
  .config/zsh/zsh-local, zshenv-local
  .config/opencode/opencode.json      absolute paths, REA server
  Library/Application Support/com.mitchellh.ghostty/config
```

`config.macos.toml` and `config.linux.toml` replace `[bootstrap]
dotfile_groups`, so each OS names every group it needs:

```toml
# config.macos.toml
[bootstrap]
dotfile_groups = ["home", "macos"]
```

## Decisions

| Decision | Reason | Rejected alternative |
| --- | --- | --- |
| One branch, OS groups | `mac-dotfile` drifted from `main` in both directions; 574 commits of divergence hid 17 nvim files and 7 opencode commits | A branch per machine, or one branch with a rule to sync |
| `home`/`linux`/`macos` groups, `manifest = "git"` | Only indexed files deploy, so a new file needs `git add` and runtime state never leaks in | Stow with a `.stow-local-ignore` |
| `[tools]` owns the toolchain | Same versions on both platforms, no sudo, one lockfile | Homebrew on both, Mason, `pacman` on Linux |
| `mise bootstrap` owns packages and services | Declared, checkable, and `status` shows drift | `arch_post_install.sh` and `mac_setup.sh` doing the work |
| Absent runtime state | The repository stays clean, gitleaks passes, and an app cannot write into git | Ignoring the files in `.gitignore` and living with them in the tree |
| Absolute-path entries in a per-OS `opencode.json` | opencode loads `opencode.json` before `opencode.jsonc` and merges them, so the shared file stays portable | One file with per-host paths, or templates (kept as the fallback) |
| Shared skills from `~/src/agent-skills` | Both machines already agree on the commit; drift came from `~/.agents` being a second clone | Per-machine skill copies |
| Workspace skills in the workspace | Work content stays with the workspace that uses it, and needs no global host file | Keeping them in the dotfiles repository or in a global skill list |
| Secrets in `fnox` with one age identity per machine | The user's stated pain is secrets scattered across machines | Plain `.env` files, Keychain-only, or a secret per machine |
| Comment ratchet covers every tracked file | The mise config holds the machine decisions, so comments there matter | Counting only code files |
| Only Rex declared as a macOS app | The other apps are updated by the App Store, their vendor, or the work MDM; declaring them would fight that owner | Declaring every app in `/Applications` |
| Rex pinned to a snapshot build | The vendor ships beta snapshots on an appcast, and mise needs a URL and a sha256; the pin records the exact build | Following the appcast, which mise cannot read |
| `~/JT-notes` on both machines | The configured path existed on neither; `NOTES_DIR` in `.zshenv` sets one path for the shell, Neovim, and the opencode reference | A host-specific path per tool |
| `[tasks.doctor-remote]` instead of `[bootstrap.remote]` | The remote runner sends a project directory; this repository is a global config deployed by symlink | Duplicating the OS selection in a project file |

## Skill model

`mise skills` links each declared skill into the directories that agents read:

```toml
[settings.skills]
global_dirs = [".agents/skills", ".config/opencode/skills"]
auto_sync = true
prune = true

[skills.handoff]
source = "path:src/agent-skills/skills/handoff"
```

- Shared skills: 26 entries in `home/.config/mise/config.toml`, from
  `~/src/agent-skills`. Both machines link the same 26, plus the `fnox` skill
  that the fnox tool ships, so `mise skills ls` counts 27.
- `browse` is global: it drives the browser and lives in `~/src/agent-skills`.
  The `read_webpage` OpenCode plugin tool replaces the built-in `webfetch` on
  both machines and runs `firecrawl-local` for scrape, map, crawl, and local
  PDF or Office files. It is a direct tool (`codemode: false`) and saves
  oversized output to a temp file. The `webfetch` permission is allowed, so
  Code Mode `fetch()` remains available.
- `ui-design` is one merged global UI skill: it combines visual design
  principles, code-level interface guidelines, rendered-screen checklists, and
  modern web platform guides under `skills/ui-design/`.
- User-invoked skills: `socratic-tutor` and `retro` set
  `metadata.opencode/autoinvoke: false` and stay in the shared global set.
- Workspace skills live in `~/work/airrlabs/adam/.agents/skills/` and load only
  for sessions under `adam`. They include `vercel-react-best-practices`,
  `to-tickets`, and the work-only skills. The directory is tracked in a git
  repository rooted at `~/work/airrlabs/adam/.agents`. The host-only
  `config.work.toml` and `miserc.local.toml` are removed; `~/src/work-skills`
  keeps the `verify-remotely` archive only.
- `prune = true` removes a link that is no longer declared. It never removes a
  real directory, so a first sync on a machine that still holds plain skill
  directories leaves them alone; move them to the source first.

## Secret model

- `home/.config/fnox/config.toml` holds the encrypted values, committed.
- `~/.config/age/keys.txt` is the identity, mode `0600`, one copy per machine and
  never in the repository.
- A secret that must exist as a file is declared with `mode = "fnox"`:

  ```toml
  [dotfiles]
  "~/.config/opencode/ntfy.json" = { mode = "fnox" }
  ```

  `mise dot apply` writes it from the fnox store at mode `0600`. The content is
  never in the repository.
- A program that needs secrets in its environment starts through `fnox exec`,
  as `linux/.config/systemd/user/opencode.service` does.
- An interactive shell loads the values once per shell, as `.zshrc` does, only
  when `fnox` exists.

## Migration phases

Each phase ends with a check and a commit. A failed check stops the phase.

### Phase 1: macOS packages (done)

1. Inventory on the Mac: `brew list --formula`, `brew list --cask`, `brew tap`.
2. Map each entry to `[bootstrap.packages]`: `brew:<name>`,
   `brew-cask:<name>`, `brew:<tap>/<name>` for a third-party tap. A tool that
   `[tools]` owns is dropped from the list, not declared twice.
3. Write the list in `home/.config/mise/config.macos.toml` with the taps a
   declared package needs under `[bootstrap.brew.taps]`. mise taps a default
   GitHub URL on demand, so a tap that no package needs gets no entry.
4. Check: `mise bootstrap packages status` reports no missing package on the Mac,
   and `mise bootstrap packages apply --dry-run` prints no install command.
5. Code that needs no cask goes to `[bootstrap.packages."macos-app:<name>"]`.
6. A tap cask whose definition uses a feature mise does not implement keeps
   Homebrew as its owner and is not declared; the inventory records it.

Rollback: revert the commit. Packages installed by a mistake stay installed;
`brew uninstall` is a manual step.

### Phase 2: the last four skills (done)

1. Add `browse` to `~/src/agent-skills/skills/browse`: merge the Mac's version
   with the repository's `browser` skill, and remove the knockon-only wording.
   `browse` is shared in `agent-skills`. `firecrawl-local` was removed from the
   shared skills in the December 2026 cleanup and replaced by the
   `read_webpage` OpenCode plugin tool.
2. Create `~/src/work-skills` (private) with `m365-connector` and
   `teams-browser`; both moved to `~/work/airrlabs/adam/.agents/skills/` and
   were removed in the December 2026 skill audit.
3. Add `config.work.toml` on the Mac with a `[skills]` entry for each work skill.
   The file was host only and is removed after the skills moved to the
   workspace.
4. Delete `home/.config/opencode/skills/browser` from the repository, then
   `mise skills sync --global`.
5. Check: `mise skills ls` lists the shared set on both machines;
   `ls ~/.agents/skills` matches. The shared set has 29 entries: the 28
   declared here plus the `fnox` skill that fnox ships.

Rollback: revert the commit and re-link from `~/dotfiles.pre-mise`.

### Phase 3: secrets on the Mac (done)

1. Copy the age identity to the Mac: `~/.config/age/keys.txt`, mode `0600`.
2. Check: `fnox check` passes, `fnox get <name>` returns a value, and
   `fnox export --format shell` lists every declared key on both machines.
3. Declare the first file secret with `mode = "fnox"` where a program needs a
   file rather than the environment; `ntfy.json` is the first candidate. fnox
   keys a stored file by its target path, so one value serves every machine.

Rollback: remove the identity from the Mac. No repository change is involved.

### Phase 4: remove the old Mac clone (done)

1. Confirm the new tree passes `mise run doctor` and opencode loads its servers.
2. Delete `~/dotfiles.pre-mise` and `~/dotfiles-backup-*.tgz` on the Mac.
3. Check: `mise run doctor` still passes and `~/dotfiles` is the only clone.

Rollback: the repository is on origin, so a clone restores the tree. Files that
were only in the old clone are gone after this phase; the list is in the
inventory.

### Phase 5: macOS defaults, launchd, and the remote check (done)

- `[bootstrap.settings.macos]` in `config.macos.toml` declares the values the
  Mac already had, so apply writes a preference only when it drifts. A raw
  `tilesize = 46.0` is used because macOS stores that value as a real.
- No launchd entry: every loaded third-party service is written by a declared
  package or by the app itself.
- `[tasks.doctor-remote]` runs `mise run doctor` on a named host over ssh, so
  either machine checks the other. It replaces `[bootstrap.remote.hosts]`,
  which sends a project directory: this repository is a global config deployed
  by symlink, and an inventory entry would duplicate the OS selection.

### Phase 6: verify and hand off between machines (done)

- `verify-remotely` was removed from the work skills in the December 2026
  skill audit; its source stays in `~/src/work-skills/archive/`.
- `wip-handoff` names a source host and a target host, and puts neither in the
  handoff document. The snapshot stays a git commit, so a repository with no
  remote gets a bare repository on the target instead of a zip copy.

### After the phases: the remaining inventory (done)

- `/Applications`: Rex is a `macos-app:rex` entry with a pinned URL and
  sha256. Every other app stays with the App Store, its vendor, or the MDM.
- `~/.local/bin`: `rea` is `npm:rea-agents` and `opentunnel` is
  `cargo:opentunnel-cli`, both in `[tools]`; `browse` uses its official
  installer; the `teams` symlink was removed with the work skill;
  `plannotator` stays undeclared.
- The notes path is `~/JT-notes` on both machines. `NOTES_DIR` in `.zshenv`
  holds it once, and `lua/config/notes.lua` reads it with a `~/JT-notes`
  fallback.

## Host path rule

A config file with an absolute path that differs per machine has three options,
in this order:

1. `~`-relative and bare commands, when the tool expands them.
2. A per-OS file in the group (`linux/.config/opencode/opencode.json`).
3. `mode = "template"` with a variable from `config.local.toml`.

The current choice is 2. A host-only value that is not an OS difference goes to
`config.local.toml` or `mode = "template"`. A path that can be the same on both
machines is aligned instead: the notes repository sits at `~/JT-notes`, and the
Neovim config reads that one value.

## Open questions

1. Does `[tools]` need a second Neovim (0.14 nightly) on the Mac for libghostty?
   The grill accepted "0.13 daily, 0.14 side by side on the Mac"; nothing is
   declared yet.
2. Which of the remaining `~/.local/bin` tools get an owner: `k6-mcp` (a custom
   k6 build), the uv tools, `herdr`, `log`, `ntfy`, `node_exporter`,
   `coderabbit`, and `claude`? `plannotator` stays undeclared and unused.
