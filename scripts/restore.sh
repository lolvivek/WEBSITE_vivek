#!/usr/bin/env bash
# Restores a backup created by scripts/backup.sh.
#   ./scripts/restore.sh backups/20260101T030000Z
# The stack must be running. The app and Caddy are stopped during the restore.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SRC="${1:-}"
if [ -z "$SRC" ] || [ ! -d "$SRC" ]; then
  echo "Usage: $0 <backup-directory>" >&2
  exit 1
fi

echo "[restore] verifying backup integrity"
(cd "$SRC" && sha256sum -c SHA256SUMS.txt)
docker compose exec -T db pg_restore --list < "$SRC/db.dump" > /dev/null
tar -tzf "$SRC/storage.tar.gz" > /dev/null

echo "[restore] stopping app and proxy"
docker compose stop caddy app

echo "[restore] restoring database"
docker compose exec -T db psql -U hydra_owner -d postgres -v ON_ERROR_STOP=1 \
  -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'hydra' AND pid <> pg_backend_pid();" > /dev/null
docker compose exec -T db pg_restore --clean --if-exists --no-owner --no-privileges \
  -U hydra_owner -d hydra < "$SRC/db.dump"

echo "[restore] restoring uploaded files"
rm -rf "$ROOT/data/storage"
mkdir -p "$ROOT/data/storage"
tar -xzf "$SRC/storage.tar.gz" -C "$ROOT/data"

if [ -f "$SRC/env.backup" ]; then
  echo "[restore] restoring .env (a copy of the previous file is kept as .env.pre-restore)"
  cp "$ROOT/.env" "$ROOT/.env.pre-restore" 2>/dev/null || true
  cp "$SRC/env.backup" "$ROOT/.env"
  chmod 600 "$ROOT/.env"
fi

echo "[restore] starting app and proxy"
docker compose up -d app caddy

echo "[restore] waiting for health check"
for i in $(seq 1 30); do
  if docker compose exec -T app node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then
    echo "[restore] complete. Health check passed."
    exit 0
  fi
  sleep 2
done
echo "[restore] health check did not pass. Check: docker compose logs app" >&2
exit 1
