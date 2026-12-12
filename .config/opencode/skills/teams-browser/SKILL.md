---
name: teams-browser
description: >-
  Read Microsoft Teams chats, channels, unread items, mentions, and message
  search from a signed-in teams.cloud.microsoft tab in Helium.
---

# teams-browser

Read the Teams data the web app keeps in the browser. The reader runs inside the
Teams page against the app's own local store.

## CLI

`teams` is on PATH at `~/.local/bin/teams`. It runs through the browse
extension, so it needs no DevTools port.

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
   If none, open one and call `browse.handoff` so the user completes SSO.
2. Read `scripts/read-teams-idb.js` and replace `__CONFIG__` with a JSON config.
3. Run it with `browse.eval`, `world: "main"`, on that tab. Done when the result
   has `chatCount > 0` or the rows the question needs.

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

- Scope: chats this browser has synced. A chat that never opened can be empty;
  open it in the UI, wait, and rerun.
- `lastAt` is cache age; data can be hours old.
- Mail, SharePoint, calendar, and tenant-wide search need another source;
  `m365-connector` covers them through the claude.ai connector.
- Writes use the UI: click the chat, click the compose box, type, press Enter.
- Keep access tokens out of output and files. Graph apps need admin consent in
  this tenant, so use the local-store path.

## Verify

`teams doctor` returns `"ok": true` with `chats > 0`. If it fails, the tab is not
signed in or the store is empty.
