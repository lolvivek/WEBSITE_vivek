# Security report

Scope: the application as built and tested locally on 2026-12-29. Controls were
checked by the automated suite in `tests/run.mjs` (91 checks) unless a line says
"not tested".

## 1. Authentication

| Control | Implementation |
| --- | --- |
| Password hashing | Argon2id through `@node-rs/argon2` (19 MiB memory, 2 iterations, 1 lane). Tested: the stored hash starts with `$argon2id$` and does not contain the plaintext. |
| No hardcoded credentials | No user or password exists in code. The first admin is created at runtime. |
| No public registration | The only account creation route is `POST /api/auth/setup`. It works only while `admins` is empty, requires `SETUP_TOKEN` (constant-time compare) and has a per-IP attempt limit. Tested: a second setup returns 409. |
| First-admin flow | `/<ADMIN_PATH>/setup` creates the owner, then TOTP enrollment is forced before any admin API opens. Tested: admin APIs return 403 until enrollment is confirmed. |
| 2FA (TOTP) | TOTP with SHA-1, 6 digits, 30 s period and a ±1 step window (`otpauth`). Required for every admin. The secret is encrypted at rest with AES-256-GCM (key = SHA-256 of `APP_SECRET`). Tested: the secret is not stored in plaintext; wrong codes fail; valid codes pass. |
| Recovery codes | 8 single-use codes, stored as SHA-256 hashes. Tested: a used code fails the next time and its hash is removed. |
| Lockout / rate limit | `login_attempts` table. 5 failed attempts per username in 15 minutes, or 20 per IP, lock login. A locked login returns 429 with `Retry-After` and does not check the password. Tested. |
| Generic errors | Unknown user and wrong password both return `401 "Invalid username or password"`. Tested. |
| Deactivated accounts | `admins.is_active`. A deactivated admin's sessions fail the SQL check on the next request and are revoked. Login returns the same generic 401 and records reason `inactive`. A stale 2FA challenge is rejected. Tested: deactivation ends the session, blocks login, and reactivation restores login. |
| Timing | Unknown usernames are checked against a dummy Argon2id hash. |
| Setup token limit | In-memory limiter: 10 failures per IP in 15 minutes. It resets on restart. |
| Operator recovery | `scripts/reset-admin.mjs` (server shell only): new random password, revokes all sessions, optional 2FA reset, writes an audit entry. Not run by the test suite. |

## 2. Sessions

- Sessions live in the `sessions` table. The cookie holds a random 256-bit
  token. The database stores only its SHA-256 hash.
- Cookie `hydra_session`: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when
  `COOKIE_SECURE=true` (forced to `true` in `docker-compose.yml`), 12 h max
  age. Tested: `HttpOnly` and `SameSite=Lax` on the setup cookie.
  The `Secure` flag over HTTPS is not tested locally.
- Rotation: a new session is created on every login and after a password change.
  Tested: old session token and old CSRF token stop working.
- Expiry: 12 h absolute and 30 min inactivity, checked in SQL on every request.
  Tested: expired and idle sessions return 401. An idle session is marked revoked.
- Revocation: logout, password change (all sessions), "log out other sessions",
  and single-session revoke. Tested.
- No auth token in `localStorage`. Only the theme choice is stored there.
- The CSRF token is readable by JavaScript by design (double-submit pattern) and
  is tied to the session row.

## 3. Authorization

- Every admin API handler calls `requireAuth(permission)`:
  - no session → 401
  - session but 2FA not enrolled → 403
  - missing permission → 403
- Roles: `owner` has `*`. `editor` has `projects.write`, `downloads.write`,
  `content.write`. Security, password and 2FA routes need `security.write`
  (owner only). Tested: an editor gets 403 on the security routes and 200 on
  project and content routes; 14 endpoints return 401 without a session.
- Admin management (`/api/admin/admins`, `PATCH /api/admin/admins/[id]`)
  needs `security.write` (owner only). It lists admins, creates an editor or
  owner, changes roles, and deactivates or reactivates accounts. Guards: an
  owner cannot change their own role or deactivate themselves (409), and the
  last active owner cannot be removed (409). Role changes apply on the next
  request because permissions are read from the database each time. Tested:
  401 without a session, 403 for an editor, 400/409 validation, promote and
  demote take effect at once, self-change refused, deactivation revokes all
  sessions of the target, reactivation restores sign-in.
- The admin list never returns password hashes, TOTP secrets or recovery code
  hashes. Tested on the response body.
- Public download and media routes check publication state in SQL. Drafts
  return 404.
- The dashboard page checks the session on the server before it renders.

## 4. CSRF and origin

- Every state-changing request must send `x-csrf-token` matching the session
  CSRF token and the `hydra_csrf` cookie (constant-time compare). The cookie is
  `SameSite=Strict`.
- `assertSameOrigin` rejects requests whose `Origin` does not match the host.
  This covers login, setup and logout. Tested: missing token, wrong token,
  missing cookie and a cross-origin request all return 403.

## 5. Admin path secrecy

- `ADMIN_PATH` comes from the environment. It must be 8–64 chars of
  `[a-z0-9-]` and is rejected if it is `admin`, `administrator`, `dashboard`
  or `manage`.
- A root catch-all route serves the admin UI only for that exact first path
  segment. All other paths return 404. Tested: `/admin`, `/administrator`,
  `/dashboard` return 404; the homepage HTML does not contain the admin path.
- The admin page sends `noindex, nofollow, nocache`.
- This is one extra layer only. Authentication and permissions do the real work.

## 6. Upload and download security

Images (covers, screenshots):
- Size limit `MAX_IMAGE_MB` (default 5 MB). Over the limit → 413. Tested.
- Type comes from magic bytes: PNG, JPEG, WebP only. Text or SVG data named
  `.png` → 415. Tested.
- Stored as `<uuid>.<type>`. The client filename is never used. Tested with a
  path-like filename.

ZIP files:
- The body is streamed to a temporary file with a `MAX_ZIP_MB` cap (default
  256 MB, 1 MB in tests). Over the cap → 413. Tested.
- The display name must end in `.zip` (415). The content must start with a ZIP
  local header (400). Tested with text bytes.
- The central directory is read without extracting. Limits: 20,000 entries;
  encrypted entries rejected; empty archive rejected; ZIP64 rejected; entry
  names with `..`, a leading `/` or a drive letter rejected; declared
  uncompressed size at most 4 GB; ratio above 100:1 when uncompressed size is
  above 10 MB rejected as a possible ZIP bomb. Tested: traversal entry, ZIP
  bomb, encrypted archive, empty archive.
- Stored at `STORAGE_DIR/downloads/<uuid>.zip` (outside `public/`). The display
  name is sanitised: `../../evil name (1).zip` becomes `evil name (1).zip`.
  Tested: storage key is a random UUID and the file is in private storage.
- Files are never extracted or executed.
- A download is served only when the version and its download item are both
  published. Otherwise 404. Headers: `application/zip`,
  `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`,
  `Cache-Control: no-store`. Tested: draft, unpublished item, published item,
  content equals the uploaded bytes.
- The media route accepts only `covers` or `screenshots`, a strict UUID key and
  a path inside the storage directory. Tested with traversal attempts.
- Deleting a version or screenshot removes the file. Tested.

Vercel Blob target (`STORAGE_DRIVER=blob`):
- Objects are private. The browser uploads directly to Blob with a
  short-lived client token issued only after admin authentication, CSRF,
  permission, target, size and content-type checks. A `pending_uploads` row
  binds the random pathname to that admin and intent for one hour.
- Nothing is downloadable after upload alone. The authenticated finalize
  step re-checks ownership and expiry (single use), reads the stored object
  back, and runs the same magic-byte or ZIP validation plus SHA-256 as the
  local path. Invalid objects are deleted and no database row is created.
  Versions still start as drafts. Tested with a mocked Blob store:
  unauthenticated and CSRF-less token requests, oversize and traversal
  pathnames, bad ZIP and fake image finalize with object deletion, draft
  download blocked, published download streamed and counted.
- Downloads and media stream through route handlers after the same
  published-only and key checks; Blob URLs are never exposed. ZIP cap is
  100 MB on this target. `HYDRA_BLOB_MOCK_DIR` is a test-only stand-in and
  must never be set on a real deployment.

## 7. Injection and output encoding

- All SQL uses parameterised queries. No identifier or value is built from user
  input into SQL text.
- React escapes all dynamic text. Tested: a project named
  `<script>alert("xss")</script>` appears as escaped text on the homepage.
- The only `dangerouslySetInnerHTML` is the constant theme script with a CSP nonce.
- Zod validates every API body, query parameter and path id. Status values,
  slugs, versions, dates and URLs use allow-lists.

## 8. Headers, CSP and HTTPS

The app sends (`next.config.ts` and `src/proxy.ts`):
- `Content-Security-Policy`: `default-src 'self'; script-src 'self'
  'nonce-…' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self'
  data: blob:; font-src 'self'; connect-src 'self'; object-src 'none';
  base-uri 'self'; form-action 'self'; frame-ancestors 'none'; manifest-src
  'self'`. `upgrade-insecure-requests` is added when `COOKIE_SECURE=true`.
  The nonce is random per request and matches the script tags. Tested: header
  present, nonce present on scripts.
- `style-src 'unsafe-inline'` is needed for React inline `style` attributes.
  Scripts stay nonce-only.
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`,
  `Cross-Origin-Opener-Policy: same-origin`,
  `Cross-Origin-Resource-Policy: same-origin`. `X-Powered-By` is off. Tested.
- HTTPS and HSTS come from Caddy in production. This was not run locally.
- Errors: known errors return a short message and the correct status. Unexpected
  errors return `500 {"error":"Internal server error"}` and are logged on the
  server only.

## 9. Audit logging

- `audit_logs` records: setup attempts, login success and failure, 2FA failure,
  logout, project changes, cover and screenshot changes, download and version
  changes, settings updates, announcement and changelog changes, password
  change, 2FA enable/disable/regenerate, session revocation, admin create,
  role change, deactivate and reactivate (actor, target username and role
  before/after in metadata). Tested: all four admin actions are present with
  the expected actor and metadata.
- `login_attempts` records every attempt with username, IP, result and reason.
- Both appear in the dashboard Security tab. Tested: expected audit actions and
  login records exist.

## 10. Database

- SQL schema in `db/migrations/` (`001_init.sql`, `002_admin_management.sql`)
  with foreign keys, a CHECK on
  project status, unique constraints (slug, username, download+version) and
  indexes on lookup columns.
- Production setup: migrations run as `hydra_owner`. The app connects as
  `hydra_app` with SELECT/INSERT/UPDATE/DELETE on tables and USAGE/SELECT on
  sequences (`db/init/01-app-role.sh`). PostgreSQL has no published host port.
  Not tested: local tests use the embedded PostgreSQL superuser.
- Database passwords are set in `.env` and passed to containers by Compose.

## 11. Secrets

- Secrets exist only in `.env` (gitignored). `.env.example` has placeholders.
- `docker-compose.yml` refuses to start without `POSTGRES_PASSWORD`,
  `APP_DB_PASSWORD` and `DOMAIN`.
- Passwords and TOTP secrets never reach the browser.

## 12. Known gaps

See [LIMITATIONS.md](LIMITATIONS.md). The main ones:

- Uploaded ZIP files are checked for structure only. They are not virus-scanned
  and entry CRC values are not checked.
- IP extraction trusts `X-Forwarded-For` and `X-Real-IP`. This is safe only when
  the app port is not exposed directly.
- CSP allows inline styles.
- TOTP only, no passkeys.
- The setup-token limiter is in memory.
- Production-only paths (Docker, Caddy HTTPS, least-privilege DB role) are not
  verified on this machine.
