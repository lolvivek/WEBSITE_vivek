import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query, queryOne } from '@/lib/db'
import { deleteStorageFile } from '@/lib/storage'
import { downloadUpdateSchema, firstIssue } from '@/lib/validation'
import { listAdminDownloads } from '../route'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Ctx = { params: Promise<{ id: string }> }

export const PATCH = route(async (req, ctx: Ctx) => {
  const auth = await requireAuth('downloads.write')
  assertCsrf(req, auth)
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid download id')
  const current = await queryOne<Record<string, unknown>>(`SELECT * FROM downloads WHERE id = $1`, [id])
  if (!current) throw new ApiError(404, 'Download not found')
  const parsed = downloadUpdateSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  const d = parsed.data
  await query(
    `UPDATE downloads SET title=$2, description=$3, platform=$4, is_published=$5, sort_order=$6, updated_at=now() WHERE id=$1`,
    [
      id,
      d.title ?? current.title,
      d.description ?? current.description,
      d.platform ?? current.platform,
      d.is_published ?? current.is_published,
      d.sort_order ?? current.sort_order,
    ],
  )
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'download.update',
    entityType: 'download',
    entityId: id,
    metadata: { fields: Object.keys(d) },
    ip: clientIp(req),
  })
  const downloads = await listAdminDownloads()
  return json({ download: downloads.find((x) => x.id === id) })
})

export const DELETE = route(async (req, ctx: Ctx) => {
  const auth = await requireAuth('downloads.write')
  assertCsrf(req, auth)
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid download id')
  const existing = await queryOne<{ id: string; title: string }>(`SELECT id, title FROM downloads WHERE id = $1`, [id])
  if (!existing) throw new ApiError(404, 'Download not found')
  const files = await query<{ storage_key: string }>(`SELECT storage_key FROM download_versions WHERE download_id = $1`, [id])
  await query(`DELETE FROM downloads WHERE id = $1`, [id])
  for (const f of files) await deleteStorageFile('downloads', f.storage_key).catch(() => {})
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'download.delete',
    entityType: 'download',
    entityId: id,
    metadata: { title: existing.title, versions: files.length },
    ip: clientIp(req),
  })
  return json({ ok: true })
})
