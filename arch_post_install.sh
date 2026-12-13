#!/usr/bin/env bash
set -euo pipefail

# Entry point for a fresh Arch install.
#
# The repository declares packages, dotfiles, tools, skills, and system files in
# the mise config. This script only brings up what mise needs: sudo, an AUR
# helper for paru, and mise itself. Then one bootstrap applies the declaration.
#
# Run it from the cloned repository:  ./arch_post_install.sh

readonly REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

log() {
    printf '[arch-post-install] %s\n' "$*"
}

die() {
    printf '[arch-post-install] ERROR: %s\n' "$*" >&2
    exit 1
}

if [[ $EUID -eq 0 ]]; then
    die "run as your user, not root"
fi

if [[ "$REPO_DIR" != "$HOME/dotfiles" ]]; then
    die "clone the repository at ~/dotfiles; the mise config resolves every path from there"
fi

log "Installing the base packages"
sudo pacman -Syu --needed --noconfirm base base-devel git curl sudo pacman-contrib

if ! command -v paru >/dev/null 2>&1; then
    log "Installing paru"
    sudo pacman -S --needed --noconfirm --asdeps git base-devel
    paru_dir="$(mktemp -d)"
    git clone --depth 1 https://aur.archlinux.org/paru.git "$paru_dir/paru"
    (cd "$paru_dir/paru" && makepkg -si --noconfirm)
    rm -rf "$paru_dir"
fi

if ! command -v mise >/dev/null 2>&1; then
    log "Installing mise"
    curl -fsSL https://mise.run | sh
fi

export PATH="$HOME/.local/share/mise/shims:$HOME/.local/bin:$PATH"

# The global config does not exist yet, so point mise at the checkout for the
# first run. That run deploys the dotfile groups, including ~/.config/mise.
log "Deploying the dotfiles"
MISE_CONFIG_DIR="$REPO_DIR/home/.config/mise" mise bootstrap --only dotfiles --yes

log "Applying packages, tools, dotfiles, and files"
mise bootstrap --yes

log "Done. Start a new shell, then run: mise run doctor"
log "User tools that mise cannot install: scripts/install-user-tools.sh, then browse pair"
log "Optional backup disk: scripts/format-backup-disk.sh /dev/sdX, then scripts/setup-backup.sh"
