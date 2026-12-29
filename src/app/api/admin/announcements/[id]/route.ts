import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query, queryOne } from '@/lib/db'
import type { Announcement } from '@/lib/types'
import { announcementSchema, firstIssue } from '@/lib/validation'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type Ctx = { params: Promise<{ id: string }> }

export const PATCH = route(async (req, ctx: Ctx) => {
  const auth = await requireAuth('content.write')
  assertCsrf(req, auth)
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid announcement id')
  const current = await queryOne<Announcement>(`SELECT id, title, body, is_published FROM announcements WHERE id = $1`, [id])
  if (!current) throw new ApiError(404, 'Announcement not found')
  const parsed = announcementSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  const a = parsed.data
  const rows = await query<Announcement>(
    `UPDATE announcements SET title=$2, body=$3, is_published=$4, updated_at=now() WHERE id=$1
     RETURNING id, title, body, is_published, created_at::text AS created_at, updated_at::text AS updated_at`,
    [id, a.title, a.body, a.is_published],
  )
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'announcement.update',
    entityType: 'announcement',
    entityId: id,
    metadata: { title: a.title },
    ip: clientIp(req),
  })
  return json({ announcement: rows[0] })
})

export const DELETE = route(async (req, ctx: Ctx) => {
  const auth = await requireAuth('content.write')
  assertCsrf(req, auth)
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid announcement id')
  const rows = await query(`DELETE FROM announcements WHERE id = $1 RETURNING id, title`, [id])
  if (rows.length === 0) throw new ApiError(404, 'Announcement not found')
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'announcement.delete',
    entityType: 'announcement',
    entityId: id,
    ip: clientIp(req),
  })
  return json({ ok: true })
})
