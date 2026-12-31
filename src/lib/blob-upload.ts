import crypto from 'node:crypto'
import { createWriteStream, promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ApiError } from './api'
import type { AuthContext } from './auth'
import { writeAudit } from './audit'
import { query, queryOne } from './db'
import { effectiveMaxZipBytes, maxImageBytes } from './env'
import {
  blobObjectSize,
  deleteBlobObject,
  deleteStorageFile,
  detectImageType,
  keyFromMediaUrl,
  mediaUrl,
  parseBlobPathname,
  readBlobObject,
  sanitizeFilename,
} from './storage'
import { firstIssue, screenshotCaptionSchema, versionMetaSchema } from './validation'
import { validateZipFile } from './zip'

// Direct browser-to-Blob uploads for the Vercel target.
//
// Flow:
//   1. Browser asks /api/admin/blob-upload for a client token, sending an
//      intent (kind + target ids + file name/size + metadata). The server
//      authenticates the admin, checks CSRF and permission, validates the
//      intent and the random pathname, stores a pending_uploads row binding
//      pathname + admin + intent, then issues a token capped by size and
//      content type. The file itself never passes through a function, so
//      the 4.5 MB function body cap does not apply.
//   2. Browser uploads straight to the private Blob store.
//   3. Browser calls /api/admin/blob-upload/finalize. The server re-checks
//      auth, CSRF and the pending row (owner, expiry, single use), reads the
//      stored object back, and runs the same validation as the Oracle path
//      (size, magic bytes for images, ZIP structure/bomb checks and SHA-256
//      for versions). Only then is the real database row created, as a
//      draft for versions. Invalid objects are deleted and never published.

export type BlobUploadKind = 'cover' | 'screenshot' | 'version'

export interface BlobUploadIntent {
  kind: BlobUploadKind
  projectId?: string
  downloadId?: string
  fileName: string
  fileSize: number
  caption?: string
  version?: string
  releaseDate?: string
  changelog?: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const KIND_SUBDIR: Record<BlobUploadKind, string> = {
  cover: 'covers',
  screenshot: 'screenshots',
  version: 'downloads',
}

const KIND_PERMISSION: Record<BlobUploadKind, string> = {
  cover: 'projects.write',
  screenshot: 'projects.write',
  version: 'downloads.write',
}

export function permissionForKind(kind: BlobUploadKind): string {
  return KIND_PERMISSION[kind]
}

export function parseIntent(raw: string | null | undefined): BlobUploadIntent {
  let data: Record<string, unknown>
  try {
    data = JSON.parse(raw || '{}') as Record<string, unknown>
  } catch {
    throw new ApiError(400, 'Upload intent is not valid JSON')
  }
  const kind = data.kind
  if (kind !== 'cover' && kind !== 'screenshot' && kind !== 'version') {
    throw new ApiError(400, 'Unknown upload kind')
  }
  const fileSize = Number(data.fileSize)
  if (!Number.isFinite(fileSize) || fileSize <= 0) throw new ApiError(400, 'File is empty')
  return {
    kind,
    projectId: typeof data.projectId === 'string' ? data.projectId : undefined,
    downloadId: typeof data.downloadId === 'string' ? data.downloadId : undefined,
    fileName: sanitizeFilename(typeof data.fileName === 'string' ? data.fileName : ''),
    fileSize,
    caption: typeof data.caption === 'string' ? data.caption : undefined,
    version: typeof data.version === 'string' ? data.version : undefined,
    releaseDate: typeof data.releaseDate === 'string' ? data.releaseDate : undefined,
    changelog: typeof data.changelog === 'string' ? data.changelog : undefined,
  }
}

export interface AuthorizedIntent {
  intent: BlobUploadIntent
  maxBytes: number
  allowedContentTypes: string[]
}

// Validates pathname shape, declared size, file type and that the target
// project/download exists. Runs before any token is issued.
export async function authorizeIntent(pathname: string, intent: BlobUploadIntent): Promise<AuthorizedIntent> {
  const parsed = parseBlobPathname(pathname)
  if (!parsed) throw new ApiError(400, 'Invalid upload pathname')
  if (parsed.sub !== KIND_SUBDIR[intent.kind]) throw new ApiError(400, 'Upload pathname does not match upload kind')
  const ext = parsed.key.split('.').pop() || ''

  if (intent.kind === 'version') {
    if (!intent.downloadId || !UUID.test(intent.downloadId)) throw new ApiError(400, 'Invalid download id')
    if (ext !== 'zip' || !/\.zip$/i.test(intent.fileName)) throw new ApiError(415, 'Only .zip files are allowed')
    const limit = effectiveMaxZipBytes()
    if (intent.fileSize > limit) {
      throw new ApiError(413, `ZIP file exceeds the ${Math.round(limit / 1024 / 1024)} MB limit for this deployment`)
    }
    const download = await queryOne(`SELECT id FROM downloads WHERE id = $1`, [intent.downloadId])
    if (!download) throw new ApiError(404, 'Download not found')
    const meta = versionMetaSchema.safeParse({
      version: intent.version ?? '',
      release_date: intent.releaseDate ?? '',
      changelog: intent.changelog ?? '',
    })
    if (!meta.success) throw new ApiError(400, firstIssue(meta.error))
    const dup = await queryOne(`SELECT 1 FROM download_versions WHERE download_id = $1 AND version = $2`, [
      intent.downloadId,
      meta.data.version,
    ])
    if (dup) throw new ApiError(409, 'This version already exists for this download')
    return { intent, maxBytes: limit, allowedContentTypes: ['application/zip', 'application/x-zip-compressed'] }
  }

  // cover / screenshot images
  if (!intent.projectId || !UUID.test(intent.projectId)) throw new ApiError(400, 'Invalid project id')
  if (!['png', 'jpg', 'webp'].includes(ext)) throw new ApiError(415, 'Only PNG, JPEG and WebP images are allowed')
  const limit = maxImageBytes()
  if (intent.fileSize > limit) throw new ApiError(413, 'Image is too large')
  const project = await queryOne(`SELECT id FROM projects WHERE id = $1`, [intent.projectId])
  if (!project) throw new ApiError(404, 'Project not found')
  if (intent.kind === 'screenshot') {
    const caption = screenshotCaptionSchema.safeParse({ caption: intent.caption ?? '' })
    intent.caption = caption.success ? caption.data.caption : ''
  }
  return { intent, maxBytes: limit, allowedContentTypes: ['image/png', 'image/jpeg', 'image/webp'] }
}

export async function createPendingUpload(auth: AuthContext, pathname: string, intent: BlobUploadIntent) {
  // Opportunistic cleanup of expired pendings and their orphan objects.
  const expired = await query<{ pathname: string }>(
    `DELETE FROM pending_uploads WHERE expires_at < now() RETURNING pathname`,
  ).catch(() => [])
  for (const row of expired) await deleteBlobObject(row.pathname).catch(() => {})
  await query(
    `INSERT INTO pending_uploads (admin_id, pathname, kind, intent)
     VALUES ($1, $2, $3, $4::jsonb)
     ON CONFLICT (pathname) DO UPDATE SET admin_id = EXCLUDED.admin_id, kind = EXCLUDED.kind,
       intent = EXCLUDED.intent, expires_at = now() + interval '1 hour'`,
    [auth.admin.id, pathname, intent.kind, JSON.stringify(intent)],
  )
}

interface PendingRow {
  id: string
  admin_id: string
  pathname: string
  kind: BlobUploadKind
  intent: BlobUploadIntent
  expired: boolean
}

async function takePendingUpload(auth: AuthContext, pathname: string): Promise<PendingRow> {
  const row = await queryOne<PendingRow>(
    `SELECT id, admin_id, pathname, kind, intent, (expires_at < now()) AS expired
       FROM pending_uploads WHERE pathname = $1`,
    [pathname],
  )
  if (!row) throw new ApiError(400, 'Upload was not authorized or has already been finalized')
  if (row.admin_id !== auth.admin.id) throw new ApiError(403, 'This upload belongs to another admin')
  // Single use: remove the pending row before validation so a finalize call
  // can never be replayed, whatever the outcome.
  await query(`DELETE FROM pending_uploads WHERE id = $1`, [row.id])
  if (row.expired) {
    await deleteBlobObject(pathname).catch(() => {})
    throw new ApiError(400, 'Upload authorization expired. Upload the file again.')
  }
  return row
}

async function readObjectBuffer(pathname: string, maxBytes: number): Promise<Buffer> {
  const object = await readBlobObject(pathname)
  if (!object) throw new ApiError(400, 'Uploaded file was not found in storage')
  if (object.size > maxBytes) throw new ApiError(413, 'Uploaded file is too large')
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of object.stream as unknown as AsyncIterable<Uint8Array>) {
    total += chunk.length
    if (total > maxBytes) throw new ApiError(413, 'Uploaded file is too large')
    chunks.push(Buffer.from(chunk))
  }
  return Buffer.concat(chunks)
}

// Streams the stored ZIP to a temp file while hashing, then runs the same
// structure and ZIP-bomb validation as the Oracle upload path.
async function validateStoredZip(pathname: string, maxBytes: number) {
  const object = await readBlobObject(pathname)
  if (!object) throw new ApiError(400, 'Uploaded file was not found in storage')
  if (object.size === 0) throw new ApiError(400, 'Uploaded file is empty')
  if (object.size > maxBytes) {
    throw new ApiError(413, `ZIP file exceeds the ${Math.round(maxBytes / 1024 / 1024)} MB limit for this deployment`)
  }
  const tmpPath = path.join(os.tmpdir(), `hydra-finalize-${crypto.randomUUID()}.part`)
  const hash = crypto.createHash('sha256')
  let total = 0
  const out = createWriteStream(tmpPath, { mode: 0o600 })
  try {
    for await (const chunk of object.stream as unknown as AsyncIterable<Uint8Array>) {
      total += chunk.length
      if (total > maxBytes) throw new ApiError(413, 'ZIP file is too large')
      hash.update(chunk)
      if (!out.write(chunk)) await new Promise<void>((resolve) => out.once('drain', resolve))
    }
    await new Promise<void>((resolve, reject) => {
      out.end(() => resolve())
      out.on('error', reject)
    })
    const zip = await validateZipFile(tmpPath)
    if (!zip.ok) throw new ApiError(400, zip.error || 'Invalid ZIP archive')
    return { total, sha256: hash.digest('hex'), entries: zip.entries }
  } finally {
    out.destroy()
    await fs.unlink(tmpPath).catch(() => {})
  }
}

// Finalize one direct-to-Blob upload. On any validation failure the stored
// object is deleted and no database row is created.
export async function finalizeBlobUpload(auth: AuthContext, pathname: string, ip: string) {
  const parsed = parseBlobPathname(pathname)
  if (!parsed) throw new ApiError(400, 'Invalid upload pathname')
  const pending = await takePendingUpload(auth, pathname)
  const intent = pending.intent
  try {
    // Re-authorize against current database state (target may have been
    // deleted, version may have been created meanwhile).
    const { maxBytes } = await authorizeIntent(pathname, intent)
    const storedSize = await blobObjectSize(pathname)
    if (storedSize === null) throw new ApiError(400, 'Uploaded file was not found in storage')
    if (storedSize === 0) throw new ApiError(400, 'Uploaded file is empty')
    if (storedSize > maxBytes) throw new ApiError(413, 'Uploaded file is too large')

    if (intent.kind === 'version') {
      const meta = versionMetaSchema.parse({
        version: intent.version ?? '',
        release_date: intent.releaseDate ?? '',
        changelog: intent.changelog ?? '',
      })
      const { total, sha256, entries } = await validateStoredZip(pathname, maxBytes)
      let row: { id: string } | undefined
      try {
        const rows = await query<{ id: string }>(
          `INSERT INTO download_versions (download_id, version, file_name, storage_key, file_size_bytes, sha256,
                  release_date, changelog, install_instructions, is_latest, is_published)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,false,false) RETURNING id`,
          [intent.downloadId, meta.version, intent.fileName, parsed.key, total, sha256, meta.release_date, meta.changelog, ''],
        )
        row = rows[0]
      } catch (err) {
        const code = (err as { code?: string }).code
        if (code === '23505') throw new ApiError(409, 'This version already exists for this download')
        throw err
      }
      await query(`UPDATE downloads SET updated_at = now() WHERE id = $1`, [intent.downloadId])
      await writeAudit({
        adminId: auth.admin.id,
        actor: auth.admin.username,
        action: 'version.upload',
        entityType: 'download_version',
        entityId: row.id,
        metadata: { download_id: intent.downloadId, version: meta.version, file_name: intent.fileName, bytes: total, entries, sha256, storage: 'blob' },
        ip,
      })
      return {
        version: {
          id: row.id,
          download_id: intent.downloadId,
          version: meta.version,
          file_name: intent.fileName,
          file_size_bytes: total,
          sha256,
          release_date: meta.release_date,
          changelog: meta.changelog,
          install_instructions: '',
          is_latest: false,
          is_published: false,
        },
      }
    }

    // Images: magic bytes must match the extension chosen at token time.
    const buf = await readObjectBuffer(pathname, maxBytes)
    const type = detectImageType(buf)
    if (!type) throw new ApiError(415, 'Only PNG, JPEG and WebP images are allowed')
    const ext = parsed.key.split('.').pop() || ''
    if (type !== ext) throw new ApiError(415, 'Image type does not match its file extension')

    if (intent.kind === 'cover') {
      const project = await queryOne<{ cover_url: string | null }>(`SELECT cover_url FROM projects WHERE id = $1`, [intent.projectId])
      if (!project) throw new ApiError(404, 'Project not found')
      const url = mediaUrl('covers', parsed.key)
      await query(`UPDATE projects SET cover_url = $2, updated_at = now() WHERE id = $1`, [intent.projectId, url])
      const oldKey = keyFromMediaUrl('covers', project.cover_url)
      if (oldKey && oldKey !== parsed.key) await deleteStorageFile('covers', oldKey).catch(() => {})
      await writeAudit({
        adminId: auth.admin.id,
        actor: auth.admin.username,
        action: 'project.cover_upload',
        entityType: 'project',
        entityId: intent.projectId,
        metadata: { type, bytes: buf.length, storage: 'blob' },
        ip,
      })
      return { cover_url: url }
    }

    const url = mediaUrl('screenshots', parsed.key)
    const row = await queryOne<{ id: string }>(
      `INSERT INTO project_screenshots (project_id, image_url, caption, sort_order)
       VALUES ($1, $2, $3, COALESCE((SELECT max(sort_order) + 1 FROM project_screenshots WHERE project_id = $1), 0))
       RETURNING id`,
      [intent.projectId, url, intent.caption ?? ''],
    )
    await query(`UPDATE projects SET updated_at = now() WHERE id = $1`, [intent.projectId])
    await writeAudit({
      adminId: auth.admin.id,
      actor: auth.admin.username,
      action: 'project.screenshot_upload',
      entityType: 'project',
      entityId: intent.projectId,
      metadata: { screenshot_id: row?.id, type, bytes: buf.length, storage: 'blob' },
      ip,
    })
    return { screenshot: { id: row?.id, project_id: intent.projectId, image_url: url, caption: intent.caption ?? '' } }
  } catch (err) {
    // Invalid or unusable object: delete it so it can never be served.
    await deleteBlobObject(pathname).catch(() => {})
    throw err
  }
}
