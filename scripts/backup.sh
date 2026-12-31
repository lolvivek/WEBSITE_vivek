#!/usr/bin/env bash
# Backs up the database, private storage and environment file.
# Run on the host from the project directory (docker compose stack must be up):
#   ./scripts/backup.sh
# Environment overrides: BACKUP_DIR, BACKUP_KEEP_DAYS (default 14)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
DEST="$BACKUP_DIR/$TS"

umask 077
mkdir -p "$DEST"

echo "[backup] PostgreSQL dump -> $DEST/db.dump"
docker compose exec -T db pg_dump -U hydra_owner -d hydra --format=custom --no-owner > "$DEST/db.dump"

echo "[backup] uploaded files -> $DEST/storage.tar.gz"
tar -czf "$DEST/storage.tar.gz" -C "$ROOT/data" storage

echo "[backup] configuration -> $DEST/env.backup"
cp "$ROOT/.env" "$DEST/env.backup"

echo "[backup] integrity checks"
docker compose exec -T db pg_restore --list < "$DEST/db.dump" > /dev/null
tar -tzf "$DEST/storage.tar.gz" > /dev/null
if [ ! -s "$DEST/env.backup" ]; then echo "[backup] env.backup is empty" >&2; exit 1; fi
sha256sum "$DEST/db.dump" "$DEST/storage.tar.gz" "$DEST/env.backup" > "$DEST/SHA256SUMS.txt"

echo "[backup] removing backups older than $KEEP_DAYS days"
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -mtime "+$KEEP_DAYS" -exec rm -rf {} +

echo "[backup] complete: $DEST"
