-- Dual deployment target support (Oracle/Docker local storage + Vercel Blob).
-- Pending direct-to-Blob uploads: a row binds one random Blob pathname to the
-- admin who was issued the upload token and to the validated upload intent.
-- The object becomes downloadable only after the finalize step validates it
-- and creates the real row; pending rows expire after one hour.
CREATE TABLE IF NOT EXISTS pending_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  pathname text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('cover', 'screenshot', 'version')),
  intent jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '1 hour'
);
CREATE INDEX IF NOT EXISTS pending_uploads_expires_idx ON pending_uploads (expires_at);

-- Real download counting (incremented only when a published file is served).
ALTER TABLE download_versions
  ADD COLUMN IF NOT EXISTS download_count bigint NOT NULL DEFAULT 0;
