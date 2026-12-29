import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query, queryOne } from '@/lib/db'
import { deleteStorageFile, keyFromMediaUrl } from '@/lib/storage'
import { firstIssue, projectUpdateSchema } from '@/lib/validation'
import { listAdminProjects } from '../route'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Ctx = { params: Promise<{ id: string }> }

export const PATCH = route(async (req, ctx: Ctx) => {
  const auth = await requireAuth('projects.write')
  assertCsrf(req, auth)
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid project id')
  const current = await queryOne<Record<string, unknown>>(`SELECT * FROM projects WHERE id = $1`, [id])
  if (!current) throw new ApiError(404, 'Project not found')

  const parsed = projectUpdateSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  const p = parsed.data
  if (p.slug && p.slug !== current.slug) {
    const dup = await queryOne(`SELECT 1 FROM projects WHERE slug = $1 AND id <> $2`, [p.slug, id])
    if (dup) throw new ApiError(409, 'A project with this slug already exists')
  }
  const merged = {
    slug: p.slug ?? current.slug,
    name: p.name ?? current.name,
    short_description: p.short_description ?? current.short_description,
    description: p.description ?? current.description,
    status: p.status ?? current.status,
    tech_stack: p.tech_stack ?? current.tech_stack,
    features: p.features ?? current.features,
    featured: p.featured ?? current.featured,
    version_info: p.version_info ?? current.version_info,
    install_instructions: p.install_instructions ?? current.install_instructions,
    sort_order: p.sort_order ?? current.sort_order,
  }
  await query(
    `UPDATE projects SET slug=$2, name=$3, short_description=$4, description=$5, status=$6,
            tech_stack=$7, features=$8, featured=$9, version_info=$10, install_instructions=$11,
            sort_order=$12, updated_at=now()
      WHERE id=$1`,
    [id, merged.slug, merged.name, merged.short_description, merged.description, merged.status, merged.tech_stack,
     merged.features, merged.featured, merged.version_info, merged.install_instructions, merged.sort_order],
  )
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'project.update',
    entityType: 'project',
    entityId: id,
    metadata: { fields: Object.keys(p) },
    ip: clientIp(req),
  })
  const projects = await listAdminProjects()
  return json({ project: projects.find((x) => x.id === id) })
})

export const DELETE = route(async (req, ctx: Ctx) => {
  const auth = await requireAuth('projects.write')
  assertCsrf(req, auth)
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid project id')
  const project = await queryOne<{ id: string; slug: string; cover_url: string | null }>(
    `SELECT id, slug, cover_url FROM projects WHERE id = $1`, [id])
  if (!project) throw new ApiError(404, 'Project not found')

  // Collect private files before the cascade delete removes the rows.
  const versionFiles = await query<{ storage_key: string }>(
    `SELECT v.storage_key FROM download_versions v JOIN downloads d ON d.id = v.download_id WHERE d.project_id = $1`, [id])
  const screenshots = await query<{ image_url: string }>(`SELECT image_url FROM project_screenshots WHERE project_id = $1`, [id])

  await query(`DELETE FROM projects WHERE id = $1`, [id])

  for (const v of versionFiles) await deleteStorageFile('downloads', v.storage_key).catch(() => {})
  for (const s of screenshots) {
    const key = keyFromMediaUrl('screenshots', s.image_url)
    if (key) await deleteStorageFile('screenshots', key).catch(() => {})
  }
  const coverKey = keyFromMediaUrl('covers', project.cover_url)
  if (coverKey) await deleteStorageFile('covers', coverKey).catch(() => {})

  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'project.delete',
    entityType: 'project',
    entityId: id,
    metadata: { slug: project.slug },
    ip: clientIp(req),
  })
  return json({ ok: true })
})
