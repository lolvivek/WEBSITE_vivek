# Testing report

Date: 2026-12-29. Environment: Windows 11, Node 24.21.0, npm 11.19.0, local
PostgreSQL (embedded-postgres 19 beta on 127.0.0.1:5433).

The app under test was the **production standalone build**
(`npm run build` → `.next/standalone/server.js`), running against a fresh
`project_hub_test` database (migrated and seeded) and a temporary storage
directory. Docker was not available on this machine.

## How to run

```sh
npm run db:dev      # keep this running
npm run build
npm test            # runs tests/run.mjs
```

The suite drops and recreates `project_hub_test`, starts its own server on
port 3100, and deletes its storage directory at the end. It does not touch the
development database.

## Result

```
TEST SUMMARY: 91 passed, 0 failed, 91 total
```

Exit code: 0.

## What the suite checked

### Website (10 checks)
- Homepage returns 200 with the hero, all four seeded projects, the carousel
  track and every section (downloads, changelog, about, contact).
- Homepage does not contain the admin path, an admin link, fake download links
  or invented download counts.
- Project detail page shows the seeded project, the status "IN DEVELOPMENT" and
  empty states for screenshots and downloads.
- Unknown project returns 404. `/downloads` returns 200 with an empty state.
- Theme toggle and no-flash theme script are present. Dark is the default.
- CSP with nonce, `nosniff`, `DENY`, referrer policy and permissions policy are
  sent. The nonce on script tags matches the header. `X-Powered-By` is absent.
- `/admin`, `/administrator` and `/dashboard` return 404.
- The storage directory is outside `public/`.

### Admin authentication (21 checks)
- Secret route redirects to setup when no admin exists. Setup page renders.
- Setup: wrong token 401 (no admin created), weak password 400, cross-origin
  403, correct token 200. The stored hash is Argon2id. The session cookie has
  `HttpOnly` and `SameSite=Lax`. A second setup returns 409.
- Admin API returns 403 until 2FA enrollment is done.
- Enrollment: secret and QR returned; secret is encrypted in the database; wrong
  code rejected; valid code enables 2FA and returns 8 recovery codes (hashed).
- Dashboard renders after enrollment.
- Logout needs CSRF (403 without it) and the server-side session stops working (401).
- Login: wrong password and unknown user give the same generic 401.
- Lockout: 5 failed logins, then 429 with `Retry-After`. Attempts are recorded.
- Password step sets an `HttpOnly`, `SameSite=Strict` challenge cookie and no
  session. Wrong TOTP → 401. No challenge cookie → 401. Valid TOTP completes
  login and rotates the session. A recovery code works once, then fails.
- The login form renders when unauthenticated.

### Session security (3 checks)
- Expired session → 401.
- Idle session (31 minutes) → 401, and the row is marked revoked.
- A random session token → 401.

### Server-side authorization and CSRF (5 checks)
- 14 admin endpoints return 401 without a session.
- A mutation without a CSRF token → 403. Wrong token → 403. Missing CSRF
  cookie → 403.
- A cross-origin mutation with a valid token → 403.

### Projects, uploads and content (11 checks)
- Create project 201; invalid slug 400; duplicate slug 409. Project appears on
  its detail page.
- Project update persists.
- A `<script>` tag in a project name is escaped on the homepage.
- Cover: real PNG accepted with a random UUID URL and `nosniff`; text or SVG
  data named `.png` → 415; oversized image → 413.
- Screenshot upload 201, served, delete removes the file (404).
- Media route rejects traversal and non-image keys.
- Settings update appears on the homepage. Announcement publish and delete work.
  Project changelog appears on the project page and can be deleted.

### Download system and upload security (17 checks)
- Download item creation works.
- ZIP upload without a session → 401; without CSRF → 403.
- Non-ZIP bytes named `.zip` → 400. `.exe` name → 415. 1.1 MB body with a 1 MB
  limit → 413. Entry `../../evil.txt` → 400. ZIP bomb (600 MB declared, about
  1 KB compressed) → 400. Encrypted archive → 400. Empty archive → 400.
- Valid ZIP: stored as a draft; name `../../evil name (1).zip` becomes
  `evil name (1).zip`; random UUID storage key; size and SHA-256 correct; file
  is in private storage.
- Duplicate version → 409.
- Draft version: download 404; not listed on the downloads page or project page.
- Published item without a published version stays hidden.
- Publish version: download 200 with `application/zip`, attachment,
  `nosniff`, `no-store`, bytes equal the upload. The downloads page shows the
  version, changelog, install instructions and link.
- Second version marked latest; the first loses `is_latest`; both are listed and
  downloadable.
- Unpublishing the item hides its versions (404, removed from project page).
  Republishing restores them.
- Malformed or unknown version ids → 404.
- Deleting a version removes the file from disk and the link stops working.

### Roles and permissions (1 check)
- An editor account (created in the test database with a known TOTP secret) can
  read projects, create and delete projects, read content and save homepage
  settings. It gets 403 for the security overview, session revocation, password
  change, 2FA change, and the admin management routes (list, create, update).

### Security management, audit log and session revocation (3 checks)
- Security overview returns login activity (success and failure), audit log and
  sessions, with the current session flagged. Expected audit actions are present.
- "Log out other sessions" ends the other device session and keeps the current one.
- The current session cannot be revoked (400). Revoking another session marks it
  revoked.

### Password change (4 checks)
- Wrong current password → 401. Weak new password → 400.
- Valid change: session and CSRF tokens rotate; other sessions fail; old token
  fails; new session works.
- Old password fails login; new password + TOTP works.

### Admin management, owner only (12 checks)
- Without a session: list, create and update return 401.
- Owner lists admins: existing accounts are present and the response has no
  password hash, TOTP secret, recovery code hash or `$argon2` value.
- Create validation: weak password 400, invalid role 400, invalid username 400,
  duplicate username (different case) 409, missing CSRF 403, no rows created.
- Create: 201, role `editor`, active, 2FA not enrolled; stored hash is Argon2id
  and does not contain the plaintext.
- The new admin signs in (2FA not enrolled yet), admin API returns 403 until
  TOTP enrollment is confirmed, then has project access and gets 403 on admins
  and security.
- Promote to owner: security and admin list open on the next request.
- Demote back to editor: security and admin list return 403 on the next
  request; project access stays.
- Owner cannot demote or deactivate themselves (409); role and state unchanged.
- Deactivate: sessions revoked (401 on next request, no active rows), login
  returns the generic 401, `deactivated_at` is set.
- Reactivate: full login with TOTP works again and the account is still an
  editor.
- Invalid id 400, unknown id 404, empty update 400, bad role 400, non-boolean
  `is_active` 400.
- Audit log has `admin.create`, two `admin.role_change` entries (editor→owner,
  owner→editor), `admin.deactivate` and `admin.reactivate`, with actor and
  metadata checked.

### 2FA management (4 checks, run last)
- Disable needs the correct password and a valid code. Bad input returns 401 or
  400 and 2FA stays on.
- Valid disable: admin API returns 403 and the dashboard forces enrollment again.
- The public site and the published download still work.
- Audit log contains password change and 2FA disable events.

## Visual checks done in a browser

Headless Microsoft Edge (Chrome DevTools Protocol) against the local
production server. Screenshots were viewed.

- Homepage at 1440 px, dark theme: hero, telemetry panel, carousel with three
  placeholder covers, project index.
- Homepage at mobile metrics (390 × 844, mobile mode): `documentElement.scrollWidth`
  is 390, so no horizontal overflow. Hero, telemetry panel and carousel stack.
- Light theme (set in `localStorage`, then reload): light palette applied.
- Project detail page (Minecraft modpack): status, feature scope with the
  "not released yet" note, empty screenshot and download states.
- Admin setup page and dashboard (projects tab) rendered with a temporary admin
  created through the real setup and enrollment flow. The temporary admin and
  rows were deleted from the development database afterwards.
- Admins tab (1440 px): owner row marked "YOU" with the role select disabled and
  no action, an active editor with a Deactivate button, and a deactivated
  editor with a Reactivate button. The temporary admins were deleted from the
  development database afterwards.

## Fixes made during testing

- `proxy.ts` was at the project root. With `src/app` it must be `src/proxy.ts`.
  After the move, CSP and nonce appeared.
- `next start` skips the proxy with `output: 'standalone'`. The start script now
  runs the standalone server, as production does.
- `/api/health` was added after a build and was first handled by the catch-all
  page. Rebuilt and verified.
- `DownloadCard` version labels were split text nodes in SSR HTML. They are now
  one string.
- Test harness fixes: GET requests with bodies, lockout state leaking between
  tests, case-sensitive SameSite check, editor permission expectation.
- `.env.example` and Compose were updated for the production variables.

## Not tested on this machine

- `docker compose build`, `docker compose up`, container health checks.
- ARM64 image build and run on Ampere A1.
- Caddy config parsing and Let's Encrypt certificates.
- `backup.sh`, `verify-backup.sh`, `restore.sh` execution. Only `bash -n` syntax
  checks passed.
- The least-privilege `hub_app` database role. Tests use a superuser.
- Browser interaction: carousel drag with a mouse, touch swipe, arrow clicks,
  theme toggle click, and admin form submissions through the UI. The code
  exists and the APIs and rendered HTML are tested, but no browser automation
  clicked through them.
- The `Secure` cookie flag over HTTPS. Local tests use HTTP with
  `COOKIE_SECURE=false`; Compose sets it to `true`.
