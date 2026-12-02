#!/usr/bin/env bash
set -euo pipefail

# Runs on a remote Rex host. Point BROWSER and xdg-open here so links open in
# the Rex app on the Mac. Deploy to ~/.local/bin/rex-browser-open on the host.
# A localhost URL opens through a port forward, so an OAuth callback that
# returns to localhost reaches the remote service.

readonly REX="${REX:-$HOME/.local/bin/rex}"

if [ "$#" -eq 0 ]; then
    printf 'usage: %s URL [URL...]\n' "$(basename "$0")" >&2
    exit 2
fi

client_id=$("$REX" client ls --json | jq -r '
    .clients[]
    | select(.info.kind == "app" and .info.platform == "macos")
    | .client_id
' | head -1)

if [ -z "$client_id" ]; then
    printf 'rex-browser-open: no Rex app is connected. Open a session on this host first.\n' >&2
    printf '  %s\n' "$@" >&2
    exit 1
fi

for url in "$@"; do
    "$REX" -C "$client_id" 'do' client.url.open url="$url"
done
