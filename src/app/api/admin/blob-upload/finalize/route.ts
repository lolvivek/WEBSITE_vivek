import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { finalizeBlobUpload } from '@/lib/blob-upload'
import { storageDriver } from '@/lib/env'

export const dynamic = 'force-dynamic'
// Finalize streams the stored object back for hashing and validation.
// Hobby functions cap at 300 seconds; the 100 MB Vercel ZIP cap keeps
// validation comfortably inside that.
export const maxDuration = 300

export const POST = route(async (req) => {
  if (storageDriver() !== 'blob') throw new ApiError(400, 'Direct uploads are only used on the Vercel deployment')
  const auth = await requireAuth()
  assertCsrf(req, auth)
  const body = (await readJson(req)) as { pathname?: unknown }
  if (typeof body.pathname !== 'string') throw new ApiError(400, 'Missing upload pathname')
  const result = await finalizeBlobUpload(auth, body.pathname, clientIp(req))
  return json(result, 'version' in result || 'screenshot' in result ? 201 : 200)
})
