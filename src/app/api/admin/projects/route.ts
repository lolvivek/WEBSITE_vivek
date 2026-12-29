import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query, queryOne } from '@/lib/db'
import type { AdminProject, ProjectStatus, Screenshot } from '@/lib/types'
import { firstIssue, projectSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

export const GET = route(async () => {
  await requireAuth()
  return json({ projects: await listAdminProjects() })
})

export const POST = route(async (req) => {
  const auth = await requireAuth('projects.write')
  assertCsrf(req, auth)
  const parsed = projectSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  const p = parsed.data
  const existing = await queryOne(`SELECT 1 FROM projects WHERE slug = $1`, [p.slug])
  if (existing) throw new ApiError(409, 'A project with this slug already exists')
  const rows = await query<{ id: string }>(
    `INSERT INTO projects (slug, name, short_description, description, status, tech_stack, features, featured, version_info, install_instructions, sort_order)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [p.slug, p.name, p.short_description, p.description, p.status, p.tech_stack, p.features, p.featured, p.version_info, p.install_instructions, p.sort_order],
  )
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'project.create',
    entityType: 'project',
    entityId: rows[0].id,
    metadata: { slug: p.slug, name: p.name },
    ip: clientIp(req),
  })
  const projects = await listAdminProjects()
  return json({ project: projects.find((x) => x.id === rows[0].id) }, 201)
})

export async function listAdminProjects(): Promise<AdminProject[]> {
  const rows = await query<Omit<AdminProject, 'screenshots'>>(
    `SELECT id, slug, name, short_description, description, status, tech_stack, features, cover_url, featured,
            version_info, install_instructions, sort_order, created_at::text AS created_at, updated_at::text AS updated_at
       FROM projects ORDER BY sort_order ASC, created_at ASC`,
  )
  const shots = await query<Screenshot & { created_at: string }>(
    `SELECT id, project_id, image_url, caption, sort_order, created_at::text AS created_at
       FROM project_screenshots ORDER BY sort_order ASC, created_at ASC`,
  )
  return rows.map((p) => ({
    ...p,
    status: p.status as ProjectStatus,
    screenshots: shots.filter((s) => s.project_id === p.id),
  }))
}
