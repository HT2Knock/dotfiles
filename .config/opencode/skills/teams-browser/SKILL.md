---
name: teams-browser
description: >-
  Read Microsoft Teams as the signed-in user from the Teams web app's local
  store, with the `teams` CLI or the browse tool. Use for Teams chats, messages,
  search, unread, mentions, and channels when the user is signed in at
  teams.cloud.microsoft in Helium. Needs no token, no Graph, and no admin
  consent.
---

# teams-browser

Read the copy of Teams that the web app keeps in the browser. No claude.ai
connector, no Microsoft token, no network call.

## CLI

`teams` is on PATH through `~/.local/bin/teams` and runs the reader through the
browse extension (`browse eval`). It needs no DevTools port, so it never shows
the remote-debugging prompt.

```bash
teams chats [--limit N] [--query TEXT] [--table]
teams messages <id|name> [--limit N] [--since ISO] [--table]
teams search <text> [--chat NAME] [--limit N] [--table]
teams unread [--limit N] [--table]
teams mentions [--all] [--limit N] [--table]
teams threads [--limit N] [--table]
teams doctor
```

JSON is the default. Add `--table` for a readable list. `--limit` defaults to
20.

Environment:

- `TEAMS_TAB` — page URL substring. Default `teams.cloud.microsoft`.
- `TEAMS_BROWSE` — browse binary. Default `browse`.
- `TEAMS_DEBUG=1` — step log on stderr.

## Agent path (no CLI)

1. Get the tab with `browse.tabs`. Use the tab at `https://teams.cloud.microsoft/`.
   If none, open one and call `browse.handoff` for SSO.
2. Read `scripts/read-teams-idb.js`. Replace `__CONFIG__` with a JSON config.
3. Run it with `browse.eval`, `world: "main"`, on that tab.

Config modes: `chats`, `messages`, `search`, `unread`, `mentions`, `threads`.
Same fields as the CLI.

## What it reads

| Store | Data |
| --- | --- |
| `replychain-manager` → `replychains-2` | messages, sender, time, text |
| `conversation-manager` → `conversations` | title, participants, last message, read horizon |
| `messaging-slice-manager` → `mentions-metadata-items` | mentions and read state |

Unread comes from `properties.consumptionhorizon` (second value) compared with
message times.

## Limits

- Reads only chats this browser has synced. A chat that never opened can be
  empty. Open it in the UI, wait, and retry.
- `lastAt` shows cache age; data can be hours old.
- No tenant-wide search, no mail, SharePoint, or calendar.
- Writes use the UI: click the chat, click the compose box, type, press Enter.
- Do not copy, print, or store access tokens. The tenant blocks all Graph apps
  without admin consent; do not try to work around it.

## Verify

`teams doctor` must return `"ok": true` with `chats > 0`. If it fails, the tab is
not signed in, Helium has no debugging port, or the store is empty.
