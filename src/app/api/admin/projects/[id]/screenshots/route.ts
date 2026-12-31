import { ApiError, clientIp, json, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query, queryOne } from '@/lib/db'
import { maxImageBytes, storageDriver } from '@/lib/env'
import { detectImageType, mediaUrl, randomStorageKey, saveBuffer } from '@/lib/storage'
import { screenshotCaptionSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const auth = await requireAuth('projects.write')
  assertCsrf(req, auth)
  if (storageDriver() === 'blob') throw new ApiError(400, 'This deployment uses direct uploads. Reload the dashboard and try again.')
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid project id')
  const project = await queryOne(`SELECT id FROM projects WHERE id = $1`, [id])
  if (!project) throw new ApiError(404, 'Project not found')

  const length = Number(req.headers.get('content-length') || 0)
  if (length > maxImageBytes() + 64 * 1024) throw new ApiError(413, 'Image is too large')

  let form: FormData
  try {
    form = await req.formData()
  } catch {
    throw new ApiError(400, 'Upload must be multipart form data')
  }
  const file = form.get('file')
  if (!(file instanceof File)) throw new ApiError(400, 'No file was uploaded')
  if (file.size === 0) throw new ApiError(400, 'File is empty')
  if (file.size > maxImageBytes()) throw new ApiError(413, 'Image is too large')
  const captionParsed = screenshotCaptionSchema.safeParse({ caption: form.get('caption') ?? '' })
  const caption = captionParsed.success ? captionParsed.data.caption : ''

  const buf = Buffer.from(await file.arrayBuffer())
  const type = detectImageType(buf)
  if (!type) throw new ApiError(415, 'Only PNG, JPEG and WebP images are allowed')

  const key = randomStorageKey(type)
  await saveBuffer('screenshots', key, buf)
  const url = mediaUrl('screenshots', key)
  const row = await queryOne<{ id: string }>(
    `INSERT INTO project_screenshots (project_id, image_url, caption, sort_order)
     VALUES ($1, $2, $3, COALESCE((SELECT max(sort_order) + 1 FROM project_screenshots WHERE project_id = $1), 0))
     RETURNING id`,
    [id, url, caption],
  )
  await query(`UPDATE projects SET updated_at = now() WHERE id = $1`, [id])
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'project.screenshot_upload',
    entityType: 'project',
    entityId: id,
    metadata: { screenshot_id: row?.id, type, bytes: buf.length },
    ip: clientIp(req),
  })
  return json({ screenshot: { id: row?.id, project_id: id, image_url: url, caption } }, 201)
})
