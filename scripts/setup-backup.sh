#!/usr/bin/env bash
# Prepare the backup disk for scripts/backup.sh.
#
# mise owns the packages: restic comes from [bootstrap.packages]. This script
# does the disk work, which the config cannot declare because the mount point
# and the owner depend on the disk that is plugged in. Run it once per disk,
# after scripts/format-backup-disk.sh.
set -euo pipefail

readonly MOUNT_POINT="/mnt/work"
readonly DATA_DIR="/mnt/work/backup"

log() { printf '[setup-backup] %s\n' "$*"; }

if [[ $EUID -ne 0 ]]; then
	echo "Run as root: sudo $0" >&2
	exit 1
fi

if ! command -v restic >/dev/null 2>&1; then
	echo "restic is missing. Run: mise bootstrap packages apply" >&2
	exit 1
fi

if ! grep -q "[[:space:]]${MOUNT_POINT}[[:space:]]" /etc/fstab; then
	echo "No fstab entry for $MOUNT_POINT. Run scripts/format-backup-disk.sh first." >&2
	exit 1
fi

log "Mounting backup disk"
systemctl daemon-reload
mountpoint -q "$MOUNT_POINT" || mount "$MOUNT_POINT"
findmnt "$MOUNT_POINT"

DATA_OWNER="${SUDO_USER:-root}"
readonly DATA_OWNER
log "Creating $DATA_DIR owned by $DATA_OWNER"
mkdir -p "$DATA_DIR"
chown "$DATA_OWNER:$DATA_OWNER" "$DATA_DIR"

log "Done"
log "Next: run ~/dotfiles/scripts/backup.sh"
