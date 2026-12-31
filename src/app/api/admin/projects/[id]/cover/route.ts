import { ApiError, clientIp, json, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query, queryOne } from '@/lib/db'
import { maxImageBytes, storageDriver } from '@/lib/env'
import { deleteStorageFile, detectImageType, keyFromMediaUrl, mediaUrl, randomStorageKey, saveBuffer } from '@/lib/storage'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const auth = await requireAuth('projects.write')
  assertCsrf(req, auth)
  if (storageDriver() === 'blob') throw new ApiError(400, 'This deployment uses direct uploads. Reload the dashboard and try again.')
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid project id')
  const project = await queryOne<{ id: string; cover_url: string | null }>(`SELECT id, cover_url FROM projects WHERE id = $1`, [id])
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

  const buf = Buffer.from(await file.arrayBuffer())
  const type = detectImageType(buf)
  if (!type) throw new ApiError(415, 'Only PNG, JPEG and WebP images are allowed')

  const key = randomStorageKey(type)
  await saveBuffer('covers', key, buf)
  const url = mediaUrl('covers', key)
  await query(`UPDATE projects SET cover_url = $2, updated_at = now() WHERE id = $1`, [id, url])

  const oldKey = keyFromMediaUrl('covers', project.cover_url)
  if (oldKey) await deleteStorageFile('covers', oldKey).catch(() => {})

  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'project.cover_upload',
    entityType: 'project',
    entityId: id,
    metadata: { type, bytes: buf.length },
    ip: clientIp(req),
  })
  return json({ cover_url: url })
})

export const DELETE = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const auth = await requireAuth('projects.write')
  assertCsrf(req, auth)
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid project id')
  const project = await queryOne<{ id: string; cover_url: string | null }>(`SELECT id, cover_url FROM projects WHERE id = $1`, [id])
  if (!project) throw new ApiError(404, 'Project not found')
  await query(`UPDATE projects SET cover_url = NULL, updated_at = now() WHERE id = $1`, [id])
  const oldKey = keyFromMediaUrl('covers', project.cover_url)
  if (oldKey) await deleteStorageFile('covers', oldKey).catch(() => {})
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'project.cover_remove',
    entityType: 'project',
    entityId: id,
    ip: clientIp(req),
  })
  return json({ ok: true })
})
