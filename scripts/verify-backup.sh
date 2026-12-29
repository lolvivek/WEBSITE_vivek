#!/usr/bin/env bash
# Checks a backup directory without restoring it.
#   ./scripts/verify-backup.sh backups/20260101T030000Z
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SRC="${1:-}"
if [ -z "$SRC" ] || [ ! -d "$SRC" ]; then
  echo "Usage: $0 <backup-directory>" >&2
  exit 1
fi

echo "[verify] checksums"
(cd "$SRC" && sha256sum -c SHA256SUMS.txt)
echo "[verify] database dump listing"
docker compose exec -T db pg_restore --list < "$SRC/db.dump" | head -n 5
echo "[verify] storage archive listing"
tar -tzf "$SRC/storage.tar.gz" | head -n 5
echo "[verify] backup is readable"
