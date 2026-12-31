# HYDRA

Project hub for PRITHVI, OmniVault, the E-book Generator and Minecraft mods
and modpacks, with a private admin dashboard. HYDRA is its own project and
repository, separate from the Omni mod.
Built with Next.js 16 (App Router, TypeScript), Tailwind CSS v4, PostgreSQL and
server-side authentication (Argon2id + TOTP). One codebase, two deployment
targets: Vercel with Neon Postgres and Vercel Blob, or Docker Compose with
Caddy on an Oracle Cloud VM. **Nothing has been deployed yet.**

## What is included

- Public site: intro strip, sliding featured rail (drag, touch, arrows,
  keyboard), latest releases, searchable project catalogue with category
  filters, Minecraft panel, project pages, downloads, changelog, about and
  contact, minimal footer.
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
  [Deployment](docs/DEPLOYMENT.md), [Vercel](docs/VERCEL.md).

## Architecture

| Layer | Choice |
| --- | --- |
| Frontend | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4 |
| Backend | Next.js route handlers (Node runtime) |
| Database | PostgreSQL (`pg` driver, SQL migrations, parameterised queries) |
| Auth | Own server-side implementation: Argon2id (`@node-rs/argon2`), TOTP (`otpauth`), DB sessions |
| Storage | `STORAGE_DRIVER=local`: host directory outside the webroot. `STORAGE_DRIVER=blob`: private Vercel Blob store |
| Reverse proxy | Caddy on Oracle (automatic HTTPS); Vercel edge on Vercel |
| Deployment | Docker Compose (Caddy, app, migrate, PostgreSQL), or Vercel Functions |
| Target | Oracle Cloud VM (x86_64 or Ampere A1 ARM64), or Vercel + Neon Postgres |

No Redis or other hosted services are used. On Vercel, uploads go directly
from the browser to the private Blob store with a server-issued token, then
the server validates the stored file before it becomes downloadable.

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
| `npm run db:seed` | Seed the four initial projects and settings (no seeded changelog: entries
  are added when something actually ships) |
| `./scripts/backup.sh` | Backup database, storage and `.env` (Docker host) |
| `./scripts/verify-backup.sh <dir>` | Check a backup without restoring |
| `./scripts/restore.sh <dir>` | Restore a backup (Docker host) |
| `node --env-file=.env scripts/reset-admin.mjs <user> [--disable-2fa]` | Operator password reset |

## Project layout

```
src/app/            pages: (site)/ home, projects, projects/[slug], downloads,
                    changelog, about, [...slug] admin entry
src/app/api/        auth, admin, download, media, health route handlers
src/components/     site/ (carousel, cards) and admin/ (dashboard tabs, auth screens)
src/lib/            db, auth, password, totp, rate-limit, storage, zip, validation, queries
src/proxy.ts        CSP nonce and security headers
db/migrations/      SQL schema (001_init.sql)
db/init/            PostgreSQL container init: least-privilege app role
scripts/            migrate, seed, dev-db, reset-admin, backup, restore, verify
tests/              end-to-end test suite and ZIP builder
docs/               security, testing, deployment, limitations, checklist
public/seed/covers  original SVG cover art used by the seed
```

## Deployment: two targets, one codebase

- **Vercel (free tier, no server needed):** Neon Postgres plus a private
  Vercel Blob store, `STORAGE_DRIVER=blob`, ZIP cap 100 MB. Beginner
  walkthrough in [docs/VERCEL.md](docs/VERCEL.md).
- **Oracle Cloud:** Docker Compose with Caddy and PostgreSQL,
  `STORAGE_DRIVER=local`, ZIP cap 256 MB. Steps, resource recommendations,
  ARM64 notes, backups and restore in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

Both are prepared but **not deployed**. The Docker and ARM64 steps were not
run on the build machine (no Docker there), and the Vercel path was tested
with a mocked Blob store, not a live Vercel account. Moving between targets
is an environment change plus copying the database and files; see
docs/VERCEL.md.

## Design notes

HYDRA uses a dark, artwork-led catalogue design: stacked charcoal panels
(`#151518`) on a near-black page (`#0A0A0C`) in a centred column, hairline
borders, sharp 6px corners, artwork-first project cards with a per-project
accent colour, and one amber hub accent (`#F0A832`) for primary actions and
focus. The light theme is a warm paper version of the same system.
Typography: IBM Plex Sans for UI and headings, IBM Plex Mono only for
versions, sizes, hashes and dates, self-hosted through `@fontsource`.
Themes are stored in `localStorage` and applied before first paint. Motion
is restrained (hover emphasis, short reveals, sliding rail) and respects
`prefers-reduced-motion`.

Library picks: `clsx` for class names, `sonner` for toasts, native `<dialog>`
for confirmation dialogs, and a small inline theme script instead of
`next-themes` (this avoids a theme script that could conflict with the strict
CSP). No carousel library: dragging, snapping and arrows are written directly.
