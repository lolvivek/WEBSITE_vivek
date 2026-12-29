# Deployment guide — Oracle Cloud Infrastructure (prepared, not executed)

The application is ready to run on an Oracle Cloud VM with Docker Compose and
Caddy. Nothing in this guide has been run against Oracle Cloud. Docker is not
installed on the build machine, so `docker compose build/up` and ARM64 builds
must be verified on the target host (see "Deployment test status" below).

## 1. Recommended resources

| Scenario | Shape | Notes |
| --- | --- | --- |
| Website only | 1 OCPU / 1 GB x86 (AMD) or 1 OCPU / 2 GB Ampere A1 | Workable: app cap 512 MB, DB 512 MB, Caddy 128 MB. 2 GB is safer. |
| Website + small Minecraft server | 4 OCPU / 24 GB Ampere A1 (Always Free tier) or larger | The site is capped by `APP_CPU_LIMIT`, `APP_MEM_LIMIT`, `DB_MEM_LIMIT`, `CADDY_MEM_LIMIT`, so it cannot starve the game server. |

Default caps in `docker-compose.yml` (override in `.env`):
`APP_MEM_LIMIT=512m`, `APP_CPU_LIMIT=1.0`, `DB_MEM_LIMIT=512m`,
`CADDY_MEM_LIMIT=128m`. With Minecraft on the same VM, lower the app to
`APP_MEM_LIMIT=384m` and `APP_CPU_LIMIT=0.5` if the game server needs the room.
The website uses no Redis and no background workers.

If the VM has 1 GB RAM, add swap (for example 1 GB) before the first Docker
build so the build does not run out of memory.

## 2. VM and firewall

1. Create an Ubuntu 24.04 VM (x86_64 or Ampere A1 ARM64). Both work: all images
   are multi-arch (`node:24-bookworm-slim`, `postgres:17-alpine`,
   `caddy:2-alpine`), and `@node-rs/argon2` has prebuilt `linux-x64-gnu` and
   `linux-arm64-gnu` binaries.
2. In the OCI VCN security list, allow inbound TCP 80 and 443 from `0.0.0.0/0`.
   Do **not** open 3000 or 5432.
3. Oracle Ubuntu images may also need host firewall rules:
   ```sh
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```
   Check the current rule numbers first with
   `sudo iptables -L INPUT --line-numbers`.
4. Point a DNS A/AAAA record (for example `hub.example.com`) at the VM's public IP.

## 3. Install Docker

```sh
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER    # log out and back in
docker compose version
```

## 4. Get the code and configure

```sh
sudo mkdir -p /opt/project-hub && sudo chown $USER /opt/project-hub
git clone <your-repository-url> /opt/project-hub
cd /opt/project-hub
cp .env.example .env
```

Edit `.env` and set at least:

- `APP_SECRET` — `openssl rand -hex 32`
- `ADMIN_PATH` — `echo "hub-$(openssl rand -hex 8)"` (keep it secret; never link it)
- `SETUP_TOKEN` — `openssl rand -hex 24`
- `POSTGRES_PASSWORD`, `APP_DB_PASSWORD` — long, random, URL-safe (A–Z a–z 0–9)
- `DOMAIN` — the real domain name
- optionally the resource limits

`COOKIE_SECURE=true` and the container `DATABASE_URL` are set by
`docker-compose.yml`.

Create the persistent storage directory for the app user (uid 1001):

```sh
mkdir -p data/storage && sudo chown -R 1001:1001 data/storage
chmod 600 .env
```

`data/` holds PostgreSQL files (`data/pgdata`), uploaded files
(`data/storage`) and Caddy certificates (`data/caddy`). It is gitignored.

## 5. Start the stack

```sh
docker compose up -d --build
docker compose ps
docker compose logs -f app
```

Order: `db` (healthy) → `migrate` (runs `scripts/migrate.mjs`, exits 0) →
`app` (healthy through `/api/health`) → `caddy` (gets a Let's Encrypt
certificate). Only Caddy publishes ports 80 and 443. PostgreSQL is reachable
only on the private Compose network. Caddy terminates TLS and proxies to
`app:3000`.

Optional initial content (the site also works without it; the dashboard can
create everything):

```sh
docker compose run --rm migrate node scripts/seed.mjs
```

Then open `https://<DOMAIN>/<ADMIN_PATH>/setup` and create the first
administrator with the setup token and TOTP enrollment. Setup stops working
after the first admin exists.

Database roles: the `db` container init script (`db/init/01-app-role.sh`)
creates `hub_app` with data-only privileges. Migrations run as the owner role
`hub_owner`. The app connects as `hub_app`. The init script runs only when the
data directory is empty.

For a Docker smoke test without a domain, set `DOMAIN=localhost`. Caddy then
uses a local CA instead of a public certificate.

## 6. Updates

```sh
cd /opt/project-hub
./scripts/backup.sh
git pull
docker compose up -d --build      # migrate runs before the app restarts
docker compose ps
```

Migrations have no down path. Restore a backup if an upgrade fails.

## 7. Backups

`./scripts/backup.sh` creates `backups/<UTC timestamp>/` with:

- `db.dump` — `pg_dump --format=custom`
- `storage.tar.gz` — covers, screenshots and ZIP downloads
- `env.backup` — the `.env` file
- `SHA256SUMS.txt`

The script runs integrity checks (`pg_restore --list`, `tar -tzf`, checksum
file). Directories older than `BACKUP_KEEP_DAYS` (default 14) are removed.

Cron example:

```cron
0 3 * * * cd /opt/project-hub && ./scripts/backup.sh >> /var/log/hub-backup.log 2>&1
```

Backups stay on the same VM by default. Copy `backups/` to another place (for
example OCI Object Storage) for real disaster recovery. That offsite copy is
not automated here.

Check a backup without restoring:

```sh
./scripts/verify-backup.sh backups/20260101T030000Z
```

Restore (the stack must be up; the script stops app and Caddy while it works):

```sh
./scripts/restore.sh backups/20260101T030000Z
```

The restore script checks the checksums, restores the database with
`pg_restore --clean --if-exists`, replaces `data/storage`, restores `.env`
(the old file is kept as `.env.pre-restore`) and waits for `/api/health`.

## 8. Operator recovery

If the only admin loses the password or the authenticator:

```sh
docker compose run --rm migrate node scripts/reset-admin.mjs <username>
# add --disable-2fa if the authenticator app is also lost
```

A new random password is printed once. All sessions are revoked and an audit
entry is written. Store the output securely. You can pass `NEW_ADMIN_PASSWORD`
in the environment to avoid printing a password.

## 9. ARM64 notes

- Build on the target VM itself (`docker compose up -d --build`); Docker picks
  the native architecture. No x86-only binaries are used.
- If you build on another machine, use
  `docker buildx build --platform linux/arm64`.
- The Next.js build runs inside the builder stage, so the build-platform SWC
  binary is used.
- Check on the VM: `docker compose ps` (containers healthy) and
  `docker compose exec app node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>console.log(r.status))"`.

## 10. Deployment test status

Run on the build machine (Windows, no Docker, no psql):

- The production build succeeds and the standalone server runs (`npm start`).
- Migrations and seed run against PostgreSQL (embedded PostgreSQL 19 beta
  locally; the container uses `postgres:17-alpine`).
- The health endpoint, CSP headers, 404 behaviour and the full test suite
  (79 checks) pass against the standalone server.

Not run (verify on the target host):

- `docker compose build` and `docker compose up` for all services.
- ARM64 image build on Ampere A1.
- Let's Encrypt certificate issuance through Caddy.
- `backup.sh`, `verify-backup.sh`, `restore.sh` (they call `docker compose`;
  only `bash -n` syntax checks passed).
- The least-privilege `hub_app` role path (local tests use a superuser).
