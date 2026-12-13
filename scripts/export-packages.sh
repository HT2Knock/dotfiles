#!/usr/bin/env bash
set -euo pipefail

# Print the explicit packages of this machine as [bootstrap.packages] entries.
#
# The declaration in home/.config/mise/config.linux.toml is the source of truth.
# This script shows the live system, so a package installed by hand is easy to
# spot. Compare the output with the file, then edit the file by hand.

readonly MISE_OWNED=(neovim lazygit go nodejs npm)

is_mise_owned() {
    local name="$1" owned
    for owned in "${MISE_OWNED[@]}"; do
        if [ "$name" = "$owned" ]; then
            return 0
        fi
    done
    return 1
}

emit() {
    local manager="$1" line
    shift
    while IFS= read -r line; do
        if ! is_mise_owned "$line"; then
            printf '"%s:%s" = "latest"\n' "$manager" "$line"
        fi
    done
}

emit pacman < <(pacman -Qqen | sort)
emit aur < <(pacman -Qqem | sort)
