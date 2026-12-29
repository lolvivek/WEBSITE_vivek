import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query, queryOne } from '@/lib/db'
import type { ChangelogEntry } from '@/lib/types'
import { changelogSchema, firstIssue } from '@/lib/validation'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type Ctx = { params: Promise<{ id: string }> }

const SELECT = `SELECT c.id, c.project_id, p.name AS project_name, p.slug AS project_slug, c.version, c.title, c.body,
                       c.released_at::text AS released_at, c.is_published
                  FROM changelogs c LEFT JOIN projects p ON p.id = c.project_id`

export const PATCH = route(async (req, ctx: Ctx) => {
  const auth = await requireAuth('content.write')
  assertCsrf(req, auth)
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid changelog id')
  const current = await queryOne(`SELECT 1 FROM changelogs WHERE id = $1`, [id])
  if (!current) throw new ApiError(404, 'Changelog entry not found')
  const parsed = changelogSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  const c = parsed.data
  if (c.project_id) {
    const p = await query(`SELECT 1 FROM projects WHERE id = $1`, [c.project_id])
    if (p.length === 0) throw new ApiError(400, 'Project does not exist')
  }
  await query(
    `UPDATE changelogs SET project_id=$2, version=$3, title=$4, body=$5, released_at=$6, is_published=$7 WHERE id=$1`,
    [id, c.project_id, c.version, c.title, c.body, c.released_at, c.is_published],
  )
  const rows = await query<ChangelogEntry>(`${SELECT} WHERE c.id = $1`, [id])
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'changelog.update',
    entityType: 'changelog',
    entityId: id,
    metadata: { title: c.title, version: c.version },
    ip: clientIp(req),
  })
  return json({ changelog: rows[0] })
})

export const DELETE = route(async (req, ctx: Ctx) => {
  const auth = await requireAuth('content.write')
  assertCsrf(req, auth)
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid changelog id')
  const rows = await query(`DELETE FROM changelogs WHERE id = $1 RETURNING id, title`, [id])
  if (rows.length === 0) throw new ApiError(404, 'Changelog entry not found')
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'changelog.delete',
    entityType: 'changelog',
    entityId: id,
    ip: clientIp(req),
  })
  return json({ ok: true })
})
