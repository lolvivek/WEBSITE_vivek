import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query } from '@/lib/db'
import type { Announcement } from '@/lib/types'
import { announcementSchema, firstIssue } from '@/lib/validation'

export const dynamic = 'force-dynamic'

export const POST = route(async (req) => {
  const auth = await requireAuth('content.write')
  assertCsrf(req, auth)
  const parsed = announcementSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  const a = parsed.data
  const rows = await query<Announcement>(
    `INSERT INTO announcements (title, body, is_published) VALUES ($1,$2,$3)
     RETURNING id, title, body, is_published, created_at::text AS created_at, updated_at::text AS updated_at`,
    [a.title, a.body, a.is_published],
  )
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'announcement.create',
    entityType: 'announcement',
    entityId: rows[0].id,
    metadata: { title: a.title },
    ip: clientIp(req),
  })
  return json({ announcement: rows[0] }, 201)
})
