#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly SCRIPT_DIR
readonly TOOL_DIR="$SCRIPT_DIR/../tools/markdown-preview"

if [[ ! -d "$TOOL_DIR/node_modules/beautiful-mermaid" || ! -d "$TOOL_DIR/node_modules/marked" ]]; then
    npm ci --prefix "$TOOL_DIR" --ignore-scripts --no-audit --no-fund >&2
fi

exec node "$TOOL_DIR/preview.mjs" "$@"
