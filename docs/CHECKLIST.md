# Implementation checklist

Status as of 2026-12-29. `[x]` = done and verified locally. `[~]` = built but
not verified on this machine (see TESTING.md). `[ ]` = not built (see
LIMITATIONS.md).

## Phase 0 — Inspection and skills
- [x] Inspected the workspace (a blank Vite starter; replaced it)
- [x] Used the requested skills: `pick-ui-library`, `industrial-brutalist-ui`,
      `find-skills`, `frontend-design`, `karpathy-guidelines`
- [x] No external skills or plugins installed; no unknown code added
- [x] No paid services, no Supabase or Vercel, no external infrastructure touched

## Phase 1 — Data layer
- [x] PostgreSQL schema: roles, admins, sessions, login_attempts, audit_logs,
      projects, project_screenshots, downloads, download_versions,
      announcements, changelogs, settings
- [x] Indexes, constraints, migration runner, seed (4 projects, settings, changelog)
- [x] Local dev and test database helper (embedded-postgres)
- [~] Least-privilege `hub_app` role script for the container: not run locally

## Phase 2 — Security core
- [x] Argon2id password hashing and password policy
- [x] Server-managed sessions, HttpOnly cookies, rotation, idle and absolute expiry
- [x] TOTP 2FA (encrypted secret, QR, recovery codes) with forced enrollment
- [x] Roles (owner/editor), 401/403 on every admin API
- [x] CSRF token and origin check; login lockout and rate limit
- [x] Audit logging and login history
- [x] CSP nonce and security headers, `X-Powered-By` off
- [x] ZIP validation (structure, traversal, bomb ratio, encryption, size limit)
- [x] Image magic-byte check, random storage names, private storage directory

## Phase 3 — Public website
- [x] Homepage: hero, featured carousel, project index, downloads, changelog,
      about, contact, footer
- [x] Sliding project cards: drag, touch scroll-snap, arrows, hover, responsive
      sizes `[~]` interaction not clicked in a browser
- [x] Project detail pages (description, screenshots, features, tech, version,
      changelog, downloads, install steps, status)
- [x] Downloads page with latest version and older versions
- [x] Four initial projects with honest status and placeholder SVG covers
- [x] Dark theme default and light theme toggle, no flash, reduced-motion support
- [x] Mobile layout checked at 390 px with no horizontal overflow

## Phase 4 — Admin dashboard
- [x] Secret admin path from `ADMIN_PATH`; no public link; 404 elsewhere
- [x] First-admin setup with `SETUP_TOKEN`; disabled afterwards
- [x] Projects: create, edit, delete, cover upload and remove, screenshots, tech
      tags, status, featured
- [x] Downloads: create, edit, delete; ZIP upload; versions; publish and
      unpublish; latest; install steps
- [x] Content: homepage settings, announcements, changelogs
- [x] Security: login activity, failed attempts, audit log, change password, 2FA
      disable and recovery-code regeneration, session revoke, log out
- [x] Admins (owner only): list admins, create editor or owner, change roles,
      deactivate and reactivate accounts, audit logged
- [x] Confirmation dialogs before destructive actions
- [x] Responsive dashboard layout

## Phase 5 — Deployment preparation (nothing deployed)
- [x] `Dockerfile`: builder, migrate and runner stages; non-root user; healthcheck
- [x] `docker-compose.yml`: db (no host port, healthcheck), migrate, app
      (resource caps, healthcheck, restart), caddy
- [x] `Caddyfile` with automatic HTTPS and headers
- [x] `.env.example` with all variables
- [x] `.dockerignore` and `.gitignore`
- [x] Health endpoint `/api/health`
- [x] `scripts/backup.sh`, `verify-backup.sh`, `restore.sh`, `reset-admin.mjs`
- [x] Host-directory persistence for database, storage and Caddy data
- [x] Multi-arch images only; no x86-only binaries
- [x] `docs/DEPLOYMENT.md` (OCI steps, resources, ARM64, backups, restore)
- [~] Docker build, Compose startup, ARM64 image and backup/restore runs: verify on the VM

## Phase 6 — Testing (local)
- [x] Automated suite: 91 checks, all passing against the production standalone build
- [x] Website, auth, sessions, authorization, CSRF, uploads, ZIP attacks, roles,
      audit, password, admin management and 2FA checks
- [x] Screenshots viewed: home (desktop, mobile, light), project page, setup page,
      dashboard (projects and admins tabs)
- [x] `npm run typecheck` passes
- [x] `npm run build` passes
- [~] Browser interaction tests (drag, touch, clicks, admin forms) not automated
- [~] Docker, ARM64 and backup/restore tests not runnable here

## Not built on purpose
- [ ] Email password reset and contact form
- [ ] Offsite backup upload
- [ ] Download counters and analytics
