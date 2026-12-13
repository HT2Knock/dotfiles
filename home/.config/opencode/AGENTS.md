# Working rules

- Write all English in Simplified Technical English (STE), in responses and
  code.
- Do not use metaphors, idioms, or dramatic words such as "blast radius" or
  "foot gun".
- Write self-explanatory code. Put a non-obvious reason in an ADR, not a
  comment. The `no-comments` skill removes comment slop.
- Write a script for long research or analysis instead of many one-off commands.
- Treat questions about the codebase as read-only unless the user asks for
  changes.
- State assumptions and tradeoffs. Ask when the answer changes the work.
- Prove work on the real artifact: run the feature, read the value, inspect the
  diff. A passing compile is not proof.
- Keep long-running work visible in Rex:
  `rex run --focus=false --json -- <command>`, then read it with
  `rex capture -b <block_id>`. Use `nohup` or `&` only when the work must
  outlive the session.
- Do reversible work without waiting for the human. Ask before an irreversible
  action.
- When the user corrects the same mistake twice, fix the cause at the highest
  level: architecture, types, a check whose error names the fix, then a test.
  Write the rule down last. Prove the check fails on the old mistake.
- Keep this file small. Put app rules in the app's `AGENTS.md`; move a large
  rule set into a skill.

## Package management

- System packages live in `[bootstrap.packages]` in the machine's
  `home/.config/mise/config.<os>.toml`. Add or remove an entry, then run
  `mise bootstrap packages status` and `mise bootstrap packages apply`.
- Tools that `[tools]` owns, such as Neovim, the LSP servers, and the formatters,
  do not go in `[bootstrap.packages]`. Add them to `[tools]` and run
  `mise install`.

## Linux package commands

- Run package commands one at a time. A second pacman process fails on the
  database lock.
- The agent shell has no TTY. Pass `--noconfirm` to paru, so pacman
  confirmation prompts do not block.
- Use `paru -Syu` for an upgrade. Never run `paru -Sy` or `pacman -Sy` alone,
  because a partial upgrade breaks an Arch system.
- Set the shell timeout to at least 1800000 ms for `paru` and `makepkg`
  commands. The password dialog and a build take longer than the 120 s default.
- The paru elevation path is `/usr/local/bin/sudo-gui`. Do not change it. Read
  the password dialog before you approve it.
