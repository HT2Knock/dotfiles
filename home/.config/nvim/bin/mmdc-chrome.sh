#!/usr/bin/env bash
set -euo pipefail

readonly MAC_CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
readonly LINUX_BROWSERS=(google-chrome-stable google-chrome chromium chromium-browser)

resolve_chrome() {
    if [[ -n "${PUPPETEER_EXECUTABLE_PATH:-}" ]]; then
        return
    fi
    if [[ -x "$MAC_CHROME" ]]; then
        export PUPPETEER_EXECUTABLE_PATH="$MAC_CHROME"
        return
    fi
    local browser
    local browser_path
    for browser in "${LINUX_BROWSERS[@]}"; do
        if command -v "$browser" >/dev/null 2>&1; then
            browser_path="$(command -v "$browser")"
            export PUPPETEER_EXECUTABLE_PATH="$browser_path"
            return
        fi
    done
}

resolve_chrome
exec mmdc "$@"
