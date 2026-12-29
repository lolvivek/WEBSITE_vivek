import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query } from '@/lib/db'
import type { AdminDownload, AdminVersion } from '@/lib/types'
import { downloadSchema, firstIssue } from '@/lib/validation'

export const dynamic = 'force-dynamic'

export const GET = route(async () => {
  await requireAuth()
  return json({ downloads: await listAdminDownloads() })
})

export const POST = route(async (req) => {
  const auth = await requireAuth('downloads.write')
  assertCsrf(req, auth)
  const parsed = downloadSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  const d = parsed.data
  const project = await query(`SELECT id FROM projects WHERE id = $1`, [d.project_id])
  if (project.length === 0) throw new ApiError(400, 'Project does not exist')
  const rows = await query<{ id: string }>(
    `INSERT INTO downloads (project_id, title, description, platform, is_published, sort_order)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [d.project_id, d.title, d.description, d.platform, d.is_published, d.sort_order],
  )
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'download.create',
    entityType: 'download',
    entityId: rows[0].id,
    metadata: { title: d.title, project_id: d.project_id },
    ip: clientIp(req),
  })
  const downloads = await listAdminDownloads()
  return json({ download: downloads.find((x) => x.id === rows[0].id) }, 201)
})

export async function listAdminDownloads(): Promise<AdminDownload[]> {
  const rows = await query<Omit<AdminDownload, 'versions' | 'all_versions'>>(
    `SELECT d.id, d.project_id, p.name AS project_name, p.slug AS project_slug, d.title, d.description,
            d.platform, d.is_published, d.sort_order
       FROM downloads d JOIN projects p ON p.id = d.project_id
      ORDER BY p.sort_order ASC, d.sort_order ASC, d.created_at ASC`,
  )
  const versions = await query<AdminVersion & { created_at: string }>(
    `SELECT v.id, v.download_id, v.version, v.file_name, v.storage_key, v.file_size_bytes::text AS file_size_bytes,
            v.sha256, v.release_date::text AS release_date, v.changelog, v.install_instructions,
            v.is_latest, v.is_published, v.created_at::text AS created_at
       FROM download_versions v ORDER BY v.release_date DESC, v.created_at DESC`,
  )
  return rows.map((d) => {
    const all = versions
      .filter((v) => v.download_id === d.id)
      .map((v) => ({ ...v, file_size_bytes: Number(v.file_size_bytes) }))
    const published = all.filter((v) => v.is_published)
    published.sort((a, b) => Number(b.is_latest) - Number(a.is_latest) || b.release_date.localeCompare(a.release_date))
    return { ...d, versions: published, all_versions: all }
  })
}
