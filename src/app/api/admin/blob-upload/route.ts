import { handleUpload, type HandleUploadBody } from '@vercel/blob/client'
import { ApiError, json, readJson, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { authorizeIntent, createPendingUpload, parseIntent, permissionForKind } from '@/lib/blob-upload'
import { storageDriver } from '@/lib/env'
import { blobMockDir, parseBlobPathname, writeMockBlobObject } from '@/lib/storage'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Issues short-lived client tokens for direct browser-to-Blob uploads.
// Only the token request is authenticated here; the file bytes go straight
// from the browser to the private Blob store. Nothing becomes downloadable
// until the finalize route validates the stored object.
export const POST = route(async (req) => {
  if (storageDriver() !== 'blob') throw new ApiError(400, 'Direct uploads are only used on the Vercel deployment')
  const body = (await readJson(req)) as HandleUploadBody

  if (blobMockDir()) {
    // Test stand-in: same auth, CSRF, intent and pending-row checks as the
    // real token path, but no Vercel token is minted. Tests then PUT the
    // file bytes to this route and call finalize, exactly like production
    // minus the Blob network hop.
    if (body.type !== 'blob.generate-client-token') throw new ApiError(400, 'Unknown upload event')
    const intent = parseIntent(body.payload.clientPayload)
    const auth = await requireAuth(permissionForKind(intent.kind))
    assertCsrf(req, auth)
    await authorizeIntent(body.payload.pathname, intent)
    await createPendingUpload(auth, body.payload.pathname, intent)
    return json({ type: 'blob.generate-client-token', clientToken: 'mock', mock: true })
  }

  const result = await handleUpload({
    body,
    request: req,
    onBeforeGenerateToken: async (pathname, clientPayload) => {
      const intent = parseIntent(clientPayload)
      const auth = await requireAuth(permissionForKind(intent.kind))
      assertCsrf(req, auth)
      const { maxBytes, allowedContentTypes } = await authorizeIntent(pathname, intent)
      await createPendingUpload(auth, pathname, intent)
      return {
        allowedContentTypes,
        maximumSizeInBytes: maxBytes,
        addRandomSuffix: false,
        allowOverwrite: false,
        validUntil: Date.now() + 60 * 60 * 1000,
        tokenPayload: JSON.stringify({ adminId: auth.admin.id, kind: intent.kind }),
      }
    },
    onUploadCompleted: async () => {
      // Deliberately a no-op. The browser calls the authenticated finalize
      // route next, which validates the stored object before any database
      // row exists. A webhook alone never publishes anything.
    },
  })
  return json(result)
})

// Mock-only byte sink for tests. Refused unless HYDRA_BLOB_MOCK_DIR is set,
// which must never happen on a real deployment. Still requires an admin
// session, CSRF and an existing pending upload for the pathname.
export const PUT = route(async (req) => {
  if (!blobMockDir()) throw new ApiError(404, 'Not found')
  const pathname = new URL(req.url).searchParams.get('pathname') || ''
  if (!parseBlobPathname(pathname)) throw new ApiError(400, 'Invalid upload pathname')
  const auth = await requireAuth()
  assertCsrf(req, auth)
  const { queryOne } = await import('@/lib/db')
  const pending = await queryOne<{ admin_id: string }>(
    `SELECT admin_id FROM pending_uploads WHERE pathname = $1 AND expires_at > now()`,
    [pathname],
  )
  if (!pending || pending.admin_id !== auth.admin.id) throw new ApiError(403, 'Upload was not authorized')
  const data = Buffer.from(await req.arrayBuffer())
  if (data.length === 0) throw new ApiError(400, 'File is empty')
  await writeMockBlobObject(pathname, data)
  return json({ ok: true, bytes: data.length })
})
