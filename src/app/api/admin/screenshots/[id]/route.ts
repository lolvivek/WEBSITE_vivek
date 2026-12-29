import { ApiError, clientIp, json, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query, queryOne } from '@/lib/db'
import { deleteStorageFile, keyFromMediaUrl } from '@/lib/storage'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const DELETE = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const auth = await requireAuth('projects.write')
  assertCsrf(req, auth)
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid screenshot id')
  const shot = await queryOne<{ id: string; project_id: string; image_url: string }>(
    `SELECT id, project_id, image_url FROM project_screenshots WHERE id = $1`, [id])
  if (!shot) throw new ApiError(404, 'Screenshot not found')
  await query(`DELETE FROM project_screenshots WHERE id = $1`, [id])
  const key = keyFromMediaUrl('screenshots', shot.image_url)
  if (key) await deleteStorageFile('screenshots', key).catch(() => {})
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'project.screenshot_delete',
    entityType: 'project',
    entityId: shot.project_id,
    metadata: { screenshot_id: id },
    ip: clientIp(req),
  })
  return json({ ok: true })
})
