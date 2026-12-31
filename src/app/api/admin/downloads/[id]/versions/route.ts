import crypto from 'node:crypto'
import { createWriteStream, promises as fs } from 'node:fs'
import path from 'node:path'
import { ApiError, clientIp, json, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query, queryOne } from '@/lib/db'
import { effectiveMaxZipBytes, storageDriver } from '@/lib/env'
import { ensureStorageDirs, randomStorageKey, sanitizeFilename, storageRoot, subdirPath } from '@/lib/storage'
import { firstIssue, versionMetaSchema } from '@/lib/validation'
import { validateZipFile } from '@/lib/zip'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const auth = await requireAuth('downloads.write')
  assertCsrf(req, auth)
  if (storageDriver() === 'blob') throw new ApiError(400, 'This deployment uses direct uploads. Reload the dashboard and try again.')
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid download id')
  const download = await queryOne<{ id: string; project_id: string }>(`SELECT id, project_id FROM downloads WHERE id = $1`, [id])
  if (!download) throw new ApiError(404, 'Download not found')

  const url = new URL(req.url)
  const parsed = versionMetaSchema.safeParse({
    version: url.searchParams.get('version') ?? '',
    release_date: url.searchParams.get('release_date') ?? '',
    changelog: url.searchParams.get('changelog') ?? '',
  })
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  const meta = parsed.data

  const dup = await queryOne(`SELECT 1 FROM download_versions WHERE download_id = $1 AND version = $2`, [id, meta.version])
  if (dup) throw new ApiError(409, 'This version already exists for this download')

  const declaredSize = Number(req.headers.get('content-length') || 0)
  const limit = effectiveMaxZipBytes()
  if (declaredSize > limit) throw new ApiError(413, `ZIP file exceeds the ${Math.round(limit / 1024 / 1024)} MB limit`)
  if (!req.body) throw new ApiError(400, 'No file body was sent')

  let rawName = req.headers.get('x-file-name') || 'download.zip'
  try { rawName = decodeURIComponent(rawName) } catch { /* keep raw */ }
  const fileName = sanitizeFilename(rawName)
  if (!/\.zip$/i.test(fileName)) throw new ApiError(415, 'Only .zip files are allowed')

  await ensureStorageDirs()
  const tmpKey = `${crypto.randomUUID()}.part`
  const tmpPath = path.join(subdirPath('tmp'), tmpKey)
  const finalKey = randomStorageKey('zip')
  const finalPath = path.join(subdirPath('downloads'), finalKey)
  if (!path.resolve(finalPath).startsWith(path.resolve(storageRoot()) + path.sep)) {
    throw new ApiError(500, 'Storage path error')
  }

  const hash = crypto.createHash('sha256')
  let total = 0
  const out = createWriteStream(tmpPath, { mode: 0o640 })
  try {
    for await (const chunk of req.body as unknown as AsyncIterable<Uint8Array>) {
      total += chunk.length
      if (total > limit) throw new ApiError(413, `ZIP file exceeds the ${Math.round(limit / 1024 / 1024)} MB limit`)
      hash.update(chunk)
      if (!out.write(chunk)) await new Promise<void>((resolve) => out.once('drain', resolve))
    }
    await new Promise<void>((resolve, reject) => { out.end(() => resolve()); out.on('error', reject) })
  } catch (err) {
    out.destroy()
    await fs.unlink(tmpPath).catch(() => {})
    throw err
  }
  if (total === 0) {
    await fs.unlink(tmpPath).catch(() => {})
    throw new ApiError(400, 'Uploaded file is empty')
  }

  const zip = await validateZipFile(tmpPath)
  if (!zip.ok) {
    await fs.unlink(tmpPath).catch(() => {})
    throw new ApiError(400, zip.error || 'Invalid ZIP archive')
  }

  await fs.rename(tmpPath, finalPath).catch(async (err) => {
    await fs.unlink(tmpPath).catch(() => {})
    throw err
  })
  const sha256 = hash.digest('hex')

  let row: { id: string } | undefined
  try {
    const rows = await query<{ id: string }>(
      `INSERT INTO download_versions (download_id, version, file_name, storage_key, file_size_bytes, sha256,
              release_date, changelog, install_instructions, is_latest, is_published)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,false,false) RETURNING id`,
      [id, meta.version, fileName, finalKey, total, sha256, meta.release_date, meta.changelog, ''],
    )
    row = rows[0]
  } catch (err) {
    await fs.unlink(finalPath).catch(() => {})
    const code = (err as { code?: string }).code
    if (code === '23505') throw new ApiError(409, 'This version already exists for this download')
    throw err
  }

  await query(`UPDATE downloads SET updated_at = now() WHERE id = $1`, [id])
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'version.upload',
    entityType: 'download_version',
    entityId: row.id,
    metadata: { download_id: id, version: meta.version, file_name: fileName, bytes: total, entries: zip.entries, sha256 },
    ip: clientIp(req),
  })
  return json(
    {
      version: {
        id: row.id,
        download_id: id,
        version: meta.version,
        file_name: fileName,
        file_size_bytes: total,
        sha256,
        release_date: meta.release_date,
        changelog: meta.changelog,
        install_instructions: '',
        is_latest: false,
        is_published: false,
      },
    },
    201,
  )
})
