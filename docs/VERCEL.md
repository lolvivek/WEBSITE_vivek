# HYDRA on Vercel (free tier) and moving to Oracle later

HYDRA is one codebase with two deployment targets, selected by environment:

| | Vercel (use this now) | Oracle Cloud (later) |
| --- | --- | --- |
| App | Vercel Functions (Next.js) | Docker Compose + Caddy |
| Database | Neon Postgres (external) | Postgres container |
| Files | Private Vercel Blob store | Private directory on the VM |
| `STORAGE_DRIVER` | `blob` | `local` |
| ZIP upload cap | 100 MB | 256 MB |
| Guide | This file | [DEPLOYMENT.md](DEPLOYMENT.md) |

Design, admin, auth, 2FA, validation and download rules are identical on
both. Only storage and the database location change.

## Honest limits of the free Vercel setup

Checked against Vercel documentation in December 2026. Limits can change;
the Vercel dashboard is the source of truth.

- **Hobby plan is personal and non-commercial.** Selling anything or running
  HYDRA as a business needs a paid plan.
- **Vercel Blob on Hobby:** 1 GB stored, 10 GB data transfer per month,
  10,000 simple operations and 2,000 advanced operations per month. Going
  over a Hobby limit blocks Blob access until the cycle resets (about
  30 days); there are no surprise charges. In practice: keep total uploaded
  ZIPs plus images under 1 GB, and expect roughly 10 GB of downloads a
  month before downloads stop working.
- **Function body cap:** requests to a Vercel Function are capped at 4.5 MB.
  HYDRA avoids this for uploads: the browser uploads ZIPs and images
  directly to Blob with a short-lived server-issued token, then the server
  validates the stored file before it becomes downloadable.
- **Function duration:** Hobby functions run up to 300 seconds. The finalize
  validation streams the stored ZIP back for hashing and ZIP checks, which
  is why the Vercel ZIP cap is 100 MB instead of 256 MB. Validation is the
  same as on Oracle; only the size cap differs.
- **Neon free tier** has its own storage and compute limits and the database
  sleeps when idle, so the first request after a quiet period can be slow.
  Check Neon's pricing page for current numbers.

## Step 1: Create the Neon database

1. Sign up at neon.tech (GitHub sign-in works) and create a project, for
   example named `hydra`. Pick a region near you.
2. In the project dashboard, open **Connect** and copy the **pooled**
   connection string. It looks like
   `postgresql://user:password@ep-something-pooler.region.aws.neon.tech/neondb?sslmode=require`.
   The `-pooler` host matters: serverless functions open many short-lived
   connections.
3. Keep this string private. It is a password.

## Step 2: Create the Vercel project

1. Push this repository to GitHub first (the `WEBSITE_vivek` repo).
2. Sign up at vercel.com with GitHub, choose **Add New, Project**, and import
   the repository.
3. Framework preset should detect **Next.js**. Leave build and output
   settings at their defaults. Do not deploy yet; add the environment
   variables first, or deploy once and redeploy after adding them.

## Step 3: Add a Blob store

1. In the Vercel project, open **Storage** and create a **Blob** store.
2. Connect it to this project. Vercel adds `BLOB_READ_WRITE_TOKEN` to the
   project environment automatically. Never paste this token into code or
   chat; it is a full read-write key to the store.
3. HYDRA stores every object as **private**. Covers, screenshots and ZIPs
   are served only through HYDRA routes after a database check, so
   unpublished downloads stay unreachable.

## Step 4: Environment variables

In **Settings, Environment Variables**, add these for Production (and
Preview if you want preview deployments to work):

| Name | Value |
| --- | --- |
| `STORAGE_DRIVER` | `blob` |
| `DATABASE_URL` | Neon pooled connection string from Step 1 |
| `APP_SECRET` | Random hex, generate with `openssl rand -hex 32` |
| `ADMIN_PATH` | Secret admin path segment, for example `hydra-` plus 16 random hex chars |
| `SETUP_TOKEN` | Random hex, generate with `openssl rand -hex 24` |
| `COOKIE_SECURE` | `true` |
| `SESSION_IDLE_MINUTES` | `30` |
| `SESSION_ABSOLUTE_HOURS` | `12` |
| `MAX_IMAGE_MB` | `5` |
| `MAX_ZIP_MB` | `256` (effective Vercel cap is still 100 MB) |

`BLOB_READ_WRITE_TOKEN` comes from Step 3; do not add it by hand.
Never set `HYDRA_BLOB_MOCK_DIR` on Vercel. It is a test-only stand-in.

Write `ADMIN_PATH` and `SETUP_TOKEN` down somewhere private. You need them
in Step 6.

## Step 5: Create the tables and seed content

Migrations run from your own computer against Neon. You need Node 24 and a
local clone of the repo:

```sh
npm install
cp .env.example .env
```

Edit `.env` and set only `DATABASE_URL` to the Neon pooled string (the other
values in this local file do not affect Vercel). Then:

```sh
npm run db:migrate
npm run db:seed
```

`db:migrate` creates all tables, including admin, sessions, projects,
downloads and pending uploads. `db:seed` adds the four projects and site
settings. Both are safe to re-run; seed does not overwrite existing content.
When a future HYDRA update adds a migration, run `npm run db:migrate` again
the same way before or right after deploying it.

## Step 6: Deploy and create your admin account

1. In Vercel, deploy the project (or push a commit to the connected branch).
2. Open `https://<your-project>.vercel.app/<ADMIN_PATH>/setup`.
3. Enter the `SETUP_TOKEN`, a username, display name and a strong password
   (12+ characters, three character classes).
4. Scan the TOTP QR code with an authenticator app, confirm the 6-digit
   code, and save the 8 recovery codes. They are shown once.
5. Setup disables itself permanently once your admin exists. After that,
   sign in at `https://<your-project>.vercel.app/<ADMIN_PATH>`.

The admin path is never linked from the public site. Treat the full admin
URL like a password.

## Step 7 (optional): Custom domain

In **Settings, Domains**, add your domain and follow Vercel's DNS
instructions. HTTPS is automatic. Your admin URL moves to the new domain;
the `ADMIN_PATH` segment stays the same.

## How updates deploy

Every push to the connected GitHub branch redeploys automatically. Pull
requests get preview deployments. If an update includes a new file in
`db/migrations`, run `npm run db:migrate` against Neon as in Step 5.
Environment variable changes need a redeploy to take effect.

Uploads from the dashboard work the same as on Oracle: covers, screenshots
and ZIP versions upload directly to Blob, are validated by the server
(magic bytes for images; ZIP structure, entry count, path safety,
compression ratio and SHA-256 for archives), and new versions start as
drafts until you publish them.

## Moving to Oracle Cloud later

When you have an Oracle VM, HYDRA moves without code changes:

1. Follow [DEPLOYMENT.md](DEPLOYMENT.md) to set up Docker Compose on the VM.
2. Copy the database: `pg_dump` the Neon database and restore it into the
   Oracle Postgres container (or start fresh with migrate + seed if you do
   not mind losing admin accounts and content).
3. Copy the files: download each Blob object and place it under the storage
   directory with the same layout, `storage/covers/<key>`,
   `storage/screenshots/<key>`, `storage/downloads/<key>`, where `<key>` is
   the file name at the end of the Blob pathname (`hydra/downloads/<key>`).
   Database rows store only the key, so nothing in the database changes.
4. Keep `APP_SECRET` and `ADMIN_PATH` identical to the Vercel values, or
   existing admins lose their 2FA secrets and the admin URL changes.
5. Set `STORAGE_DRIVER=local` (the compose file already does), point DNS at
   the VM, and start the stack. ZIP cap returns to 256 MB.

Moving back from Oracle to Vercel is the same steps in reverse.
