# Project Hub

Personal project showcase and download site with a private admin dashboard.
Built with Next.js 16 (App Router, TypeScript), Tailwind CSS v4, PostgreSQL and
server-side authentication (Argon2id + TOTP). Prepared for Docker Compose and
Caddy on an Oracle Cloud VM. **Nothing has been deployed.**

## What is included

- Public site: hero, featured-project carousel (drag, touch, arrows), project
  index, downloads, changelog, about, contact, footer.
- Project detail pages: description, features, screenshots (only real uploads),
  technology, status, version info, downloads, install steps, changelog.
- Download system: multiple versions per project, latest version highlighted,
  file size, release date, SHA-256, changelog, install steps. Only published
  items and versions are reachable. No fake counts or statistics.
- Private admin dashboard at a secret, environment-configured path:
  projects (create, edit, delete, cover, screenshots, tech tags, status,
  featured), downloads (ZIP upload, versions, publish/unpublish, latest,
  delete), content (homepage settings, announcements, changelogs), security
  (login activity, failed attempts, audit log, password, 2FA, sessions),
  admins (owner only: list admins, create editor or owner, change roles,
  deactivate and reactivate accounts).
- Real authentication: first-admin setup with a one-time token, Argon2id
  password hashing, TOTP two-factor authentication with recovery codes,
  server-managed sessions, lockouts and rate limits.
- Hardened uploads: magic-byte image checks, ZIP structure and ZIP-bomb checks,
  random storage names, private storage outside the webroot.
- Deployment files: `Dockerfile` (multi-stage, multi-arch), `docker-compose.yml`
  (Caddy → app → PostgreSQL), `Caddyfile`, `.env.example`, migration and seed
  scripts, backup/verify/restore scripts, operator reset tool.
- Reports: [Security](docs/SECURITY.md), [Testing](docs/TESTING.md),
  [Limitations](docs/LIMITATIONS.md), [Checklist](docs/CHECKLIST.md),
  [Deployment](docs/DEPLOYMENT.md).

## Architecture

| Layer | Choice |
| --- | --- |
| Frontend | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4 |
| Backend | Next.js route handlers (Node runtime) |
| Database | PostgreSQL (`pg` driver, SQL migrations, parameterised queries) |
| Auth | Own server-side implementation: Argon2id (`@node-rs/argon2`), TOTP (`otpauth`), DB sessions |
| Storage | Host directory outside the webroot (`STORAGE_DIR`) |
| Reverse proxy | Caddy (automatic HTTPS) |
| Deployment | Docker Compose (Caddy, app, migrate, PostgreSQL) |
| Target | Oracle Cloud VM (x86_64 or Ampere A1 ARM64) |

No Supabase, Vercel, Redis or other hosted services are used.

## Run locally

Requirements: Node 24 and npm. A local PostgreSQL is started by the dev helper
with `embedded-postgres`; Docker is not needed for local work.

```sh
npm install
cp .env.example .env        # set real values for APP_SECRET, ADMIN_PATH, SETUP_TOKEN
npm run db:dev              # terminal 1: local PostgreSQL on 127.0.0.1:5433 (keep running)
npm run db:migrate          # terminal 2
npm run db:seed
npm run build
npm start                   # http://127.0.0.1:3000 (production build, standalone server)
```

For hot reload use `npm run dev` on port 3000 instead of build + start.

The local `.env` has random values for `APP_SECRET`, `ADMIN_PATH` and
`SETUP_TOKEN`. Keep them private.

### First administrator

1. Read `ADMIN_PATH` and `SETUP_TOKEN` from `.env`.
2. Open `http://127.0.0.1:3000/<ADMIN_PATH>/setup` (the app redirects there while
   no admin exists). Setup stops working after the first admin exists.
3. Enter the setup token, a username, a display name and a password (12+ chars,
   three character classes).
4. Scan the TOTP QR code with an authenticator app and confirm a 6-digit code.
   Save the 8 recovery codes; they are shown once.
5. The dashboard opens. The admin path is never linked from the public site.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Next.js dev server on 127.0.0.1:3000 |
| `npm run build` | Production build, then copy static assets into `.next/standalone` |
| `npm start` | Run the standalone production server (`server.js`) |
| `npm run typecheck` | TypeScript check |
| `npm test` | End-to-end test suite (needs the local DB and a completed build) |
| `npm run db:dev` | Local PostgreSQL for development and tests (port 5433) |
| `npm run db:migrate` | Apply `db/migrations/*.sql` |
| `npm run db:seed` | Seed the four initial projects, settings and changelog |
| `./scripts/backup.sh` | Backup database, storage and `.env` (Docker host) |
| `./scripts/verify-backup.sh <dir>` | Check a backup without restoring |
| `./scripts/restore.sh <dir>` | Restore a backup (Docker host) |
| `node --env-file=.env scripts/reset-admin.mjs <user> [--disable-2fa]` | Operator password reset |

## Project layout

```
src/app/            pages: (site)/ home, projects/[slug], downloads, [...slug] admin entry
src/app/api/        auth, admin, download, media, health route handlers
src/components/     site/ (carousel, cards) and admin/ (dashboard tabs, auth screens)
src/lib/            db, auth, password, totp, rate-limit, storage, zip, validation, queries
src/proxy.ts        CSP nonce and security headers
db/migrations/      SQL schema (001_init.sql)
db/init/            PostgreSQL container init: least-privilege app role
scripts/            migrate, seed, dev-db, reset-admin, backup, restore, verify
tests/              end-to-end test suite (79 checks) and ZIP builder
docs/               security, testing, deployment, limitations, checklist
public/seed/covers  placeholder SVG cover art used by the seed
```

## Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for Oracle Cloud steps, resource
recommendations, ARM64 notes, backups and restore. The stack is prepared but
**not deployed**, and the Docker and ARM64 steps were not run on the build
machine (no Docker there).

## Design notes

The visual system combines the `industrial-brutalist-ui` skill (Tactical
Telemetry dark palette: `#0A0A0A`, `#EAEAEA`, hazard red `#FF2A2A`, zero
radius, mono metadata, scanlines) with a Swiss Industrial Print light mode
(`#F4F4F0`, ink `#0B0B0B`, red `#E61919`). Typography: Archivo (display and
body) and JetBrains Mono (data labels), self-hosted through `@fontsource`.
Themes are stored in `localStorage` and applied before first paint.

Library picks: `clsx` for class names, `sonner` for toasts, native `<dialog>`
for confirmation dialogs, and a small inline theme script instead of
`next-themes` (this avoids a theme script that could conflict with the strict
CSP). No carousel library: dragging, snapping and arrows are written directly.
