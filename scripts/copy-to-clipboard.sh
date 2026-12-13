#!/usr/bin/env bash
set -euo pipefail

if command -v pbcopy >/dev/null 2>&1; then
    exec pbcopy
fi

exec wl-copy
