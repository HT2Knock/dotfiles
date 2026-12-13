#!/usr/bin/env bash
set -euo pipefail

# Install every package declared in [bootstrap.packages].
#
# The script runs a full upgrade first. A partial upgrade breaks an Arch system.
# Run it with a graphical session, so the sudo dialog can appear.

paru -Syu --needed

if ! command -v mise >/dev/null 2>&1; then
    echo "mise is not on PATH" >&2
    exit 1
fi

mise bootstrap packages apply
