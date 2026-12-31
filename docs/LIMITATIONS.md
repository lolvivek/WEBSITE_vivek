# Remaining limitations

This list says what is not built, not tested, or limited on purpose.

## Deployment

- The Vercel target has not run on a live Vercel account or Neon database.
  Token issue, finalize validation, published-only Blob downloads, counting
  and media streaming are covered by tests against a mocked Blob store
  (`HYDRA_BLOB_MOCK_DIR`, test-only). First real deploy should upload one
  small ZIP and one cover and download them back before trusting it.
- Vercel Hobby limits apply: non-commercial use only, Blob 1 GB stored and
  10 GB transfer per month, functions up to 300 seconds. ZIP uploads cap at
  100 MB on Vercel (256 MB on Oracle) because finalize validation streams
  the stored archive back through a function. See docs/VERCEL.md.
- Expired pending Blob uploads are cleaned up when the next upload token is
  issued. An upload abandoned forever can leave one orphan object in the
  Blob store until then; it is private and never downloadable.

- The stack is **not deployed** and has not been run in Docker. Docker is not
  installed on the build machine. `docker compose build/up`, Caddy with Let's
  Encrypt, the ARM64 build on Ampere A1 and the `hydra_app` database role are
  prepared but unverified. Check them on the Oracle VM.
- The backup scripts passed only a `bash -n` syntax check. Test one backup and
  one restore on the VM before you rely on them.
- Backups go to a local `backups/` directory. There is no automatic offsite copy.
- The stack assumes one VM with local disk storage. There is no S3-style storage
  and no multi-instance setup.

## Accounts and authentication

- Admins can be created, promoted or demoted, and deactivated or reactivated in
  the dashboard (owner only). Accounts are never deleted: a deactivated admin
  stays in the table and in audit history, and can sign in again only after an
  owner reactivates it. An owner cannot change their own role or deactivate
  themselves.
- A newly created admin has no 2FA yet and must enroll at first sign-in. The
  first password is shared by the owner by hand; there is no invite email.
- There is no UI for an owner to reset another admin's password. Use
  `scripts/reset-admin.mjs` on the server.
- No email-based password reset. Recovery options are TOTP recovery codes and
  the server-side `scripts/reset-admin.mjs`.
- Second factor is TOTP only. There are no passkeys or email codes.
- Recovery codes are stored as unsalted SHA-256 hashes. The codes are random and
  long, but this is weaker than Argon2id.
- A TOTP code is accepted within ±1 time step. A code is not tracked for replay
  inside that window (normal TOTP behaviour).
- The setup-token rate limit is in memory and resets on restart. The login
  lockout is stored in the database.
- Disabling 2FA does not revoke existing sessions. The admin APIs stop working
  until 2FA is enrolled again.

## Uploads and downloads

- ZIP validation checks structure and declared sizes only. It does not
  decompress entries, check CRC values or scan for malware. Upload only trusted
  files. Users can compare the published SHA-256.
- ZIP64 archives are rejected. This is fine for the 256 MB default limit.
- Images are checked by magic bytes and size only. There is no dimension check,
  re-encode or metadata (EXIF) removal.
- There are no download counters, by design.
- Deleting a project, download, version or screenshot is immediate, with no
  trash or undo. A confirmation dialog is the only guard.
- An interrupted upload could leave an orphan file in `storage/tmp`. There is no
  cleanup job for orphans.

## Database and operations

- Expired session rows, old login attempts and audit logs are kept forever.
  There is no pruning job. Add a cron SQL task for long-running sites.
- Idle sessions are marked revoked only when they are next used.
- Migrations are plain SQL files with no down-migration. Take a backup before
  upgrades.

## Security limits

- CSP allows inline styles (`style-src 'unsafe-inline'`) because React inline
  styles need them. Scripts are nonce-only with `strict-dynamic`.
- IP rate limits trust `X-Forwarded-For` and `X-Real-IP`. This is safe only when
  the app is reached through Caddy. Compose does not publish the app port. Do
  not expose port 3000 directly.
- The secret admin path is obscurity only. Login, 2FA and lockouts still apply.
  Change `ADMIN_PATH` in `.env` and restart to rotate it.
- No notification when a new login happens. Check the Security tab.
- Login CSRF relies on the origin check and SameSite cookies. There is no
  login-specific token.

## Features not built

- Contact is a `mailto:` link, not a form.
- No search, tag filter, comments or pagination. The catalogue is personal-scale.
- No drafts or scheduled publishing for projects.
- Screenshot order follows upload order. The schema has `sort_order`, but there
  is no drag-to-reorder UI.
- Theme choice is per browser (localStorage), not per account.
- No translations, analytics or extra SEO beyond basic metadata.
- The dashboard is one page with client-side tabs. Data changes go through the
  admin API routes.

## Verification gaps

See the end of [TESTING.md](TESTING.md). Carousel drag, touch swipe, clicks and
admin form submissions through the UI were not automated. Rendering and API
behaviour were checked.
