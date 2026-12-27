#!/usr/bin/env bash
# Install the programs in packages/user-tools.txt, which mise cannot install.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
readonly SCRIPT_DIR REPO_DIR
readonly MANIFEST="$REPO_DIR/packages/user-tools.txt"

log() {
    local level="$1"
    shift
    printf '[%s] %s\n' "$level" "$*"
}

require() {
    local tool="$1"
    if ! command -v "$tool" >/dev/null 2>&1; then
        log error "missing dependency: $tool"
        return 1
    fi
}

install_official() {
    local name="$1"

    case "$name" in
        opencode)
            log info "official: opencode"
            curl -fsSL https://opencode.ai/v2/install | bash -s -- --no-modify-path
            ;;
        browse)
            log info "official: browse"
            curl -fsSL https://opencode.ai/browse/install | bash -s -- --no-setup
            ;;
        laravel-cli)
            log info "official: laravel-cli"
            curl -fsSL https://laravel.com/install.sh | LARAVEL_CLI_NO_MODIFY_PATH=1 sh
            ;;
        *)
            log error "no official installer for $name"
            return 1
            ;;
    esac
}

main() {
    local line prefix spec failures=0

    if [[ ! -f "$MANIFEST" ]]; then
        log error "manifest not found: $MANIFEST"
        return 1
    fi

    require curl || return 1

    while IFS= read -r line || [[ -n "$line" ]]; do
        line="${line%%#*}"
        line="${line//[[:space:]]/}"
        [[ -z "$line" ]] && continue

        prefix="${line%%:*}"
        spec="${line#*:}"

        case "$prefix" in
            official) install_official "$spec" || failures=$((failures + 1)) ;;
            *)
                log error "unknown source: $prefix"
                failures=$((failures + 1))
                ;;
        esac
    done < "$MANIFEST"

    if ((failures > 0)); then
        log error "$failures install(s) failed"
        return 1
    fi

    log ok "user tools installed"
}

main "$@"
