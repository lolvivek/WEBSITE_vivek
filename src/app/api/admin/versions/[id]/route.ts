import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query, queryOne } from '@/lib/db'
import { deleteStorageFile } from '@/lib/storage'
import { firstIssue, versionUpdateSchema } from '@/lib/validation'
import { listAdminDownloads } from '../../downloads/route'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Ctx = { params: Promise<{ id: string }> }

export const PATCH = route(async (req, ctx: Ctx) => {
  const auth = await requireAuth('downloads.write')
  assertCsrf(req, auth)
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid version id')
  const current = await queryOne<Record<string, unknown>>(`SELECT * FROM download_versions WHERE id = $1`, [id])
  if (!current) throw new ApiError(404, 'Version not found')
  const parsed = versionUpdateSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  const v = parsed.data

  if (v.version && v.version !== current.version) {
    const dup = await queryOne(`SELECT 1 FROM download_versions WHERE download_id = $1 AND version = $2 AND id <> $3`, [
      current.download_id, v.version, id])
    if (dup) throw new ApiError(409, 'This version already exists for this download')
  }

  await query(
    `UPDATE download_versions SET version=$2, release_date=$3, changelog=$4, install_instructions=$5,
            is_published=$6, is_latest=$7 WHERE id=$1`,
    [
      id,
      v.version ?? current.version,
      v.release_date ?? current.release_date,
      v.changelog ?? current.changelog,
      v.install_instructions ?? current.install_instructions,
      v.is_published ?? current.is_published,
      v.is_latest ?? current.is_latest,
    ],
  )
  if (v.is_latest === true) {
    await query(`UPDATE download_versions SET is_latest = false WHERE download_id = $1 AND id <> $2`, [current.download_id, id])
  }
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'version.update',
    entityType: 'download_version',
    entityId: id,
    metadata: { fields: Object.keys(v), ...(v.is_published !== undefined ? { is_published: v.is_published } : {}) },
    ip: clientIp(req),
  })
  const downloads = await listAdminDownloads()
  return json({ downloads })
})

export const DELETE = route(async (req, ctx: Ctx) => {
  const auth = await requireAuth('downloads.write')
  assertCsrf(req, auth)
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid version id')
  const current = await queryOne<{ id: string; download_id: string; version: string; storage_key: string; file_name: string }>(
    `SELECT id, download_id, version, storage_key, file_name FROM download_versions WHERE id = $1`, [id])
  if (!current) throw new ApiError(404, 'Version not found')
  await query(`DELETE FROM download_versions WHERE id = $1`, [id])
  await deleteStorageFile('downloads', current.storage_key).catch(() => {})
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'version.delete',
    entityType: 'download_version',
    entityId: id,
    metadata: { download_id: current.download_id, version: current.version, file_name: current.file_name },
    ip: clientIp(req),
  })
  return json({ ok: true })
})
