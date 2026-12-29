import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query } from '@/lib/db'
import type { ChangelogEntry } from '@/lib/types'
import { changelogSchema, firstIssue } from '@/lib/validation'

export const dynamic = 'force-dynamic'

const SELECT = `SELECT c.id, c.project_id, p.name AS project_name, p.slug AS project_slug, c.version, c.title, c.body,
                       c.released_at::text AS released_at, c.is_published
                  FROM changelogs c LEFT JOIN projects p ON p.id = c.project_id`

export const POST = route(async (req) => {
  const auth = await requireAuth('content.write')
  assertCsrf(req, auth)
  const parsed = changelogSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  const c = parsed.data
  if (c.project_id) {
    const p = await query(`SELECT 1 FROM projects WHERE id = $1`, [c.project_id])
    if (p.length === 0) throw new ApiError(400, 'Project does not exist')
  }
  const inserted = await query<{ id: string }>(
    `INSERT INTO changelogs (project_id, version, title, body, released_at, is_published)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [c.project_id, c.version, c.title, c.body, c.released_at, c.is_published],
  )
  const rows = await query<ChangelogEntry>(`${SELECT} WHERE c.id = $1`, [inserted[0].id])
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'changelog.create',
    entityType: 'changelog',
    entityId: inserted[0].id,
    metadata: { title: c.title, version: c.version },
    ip: clientIp(req),
  })
  return json({ changelog: rows[0] }, 201)
})
