import { createReadStream, promises as fs } from 'node:fs'
import { Readable } from 'node:stream'
import { NextResponse } from 'next/server'
import { queryOne } from '@/lib/db'
import { isValidStorageKey, safeStoragePath } from '@/lib/storage'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Serves only published versions of published downloads. Everything else is 404.
export async function GET(_req: Request, ctx: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await ctx.params
  if (!UUID.test(versionId)) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const row = await queryOne<{
    storage_key: string
    file_name: string
    file_size_bytes: string
  }>(
    `SELECT v.storage_key, v.file_name, v.file_size_bytes::text AS file_size_bytes
       FROM download_versions v
       JOIN downloads d ON d.id = v.download_id
      WHERE v.id = $1 AND v.is_published = true AND d.is_published = true`,
    [versionId],
  )
  if (!row || !isValidStorageKey(row.storage_key)) {
    return NextResponse.json({ error: 'Download not available' }, { status: 404 })
  }

  let fullPath: string
  try {
    fullPath = safeStoragePath('downloads', row.storage_key)
    await fs.access(fullPath)
  } catch {
    return NextResponse.json({ error: 'Download file is missing' }, { status: 404 })
  }

  const stat = await fs.stat(fullPath)
  const asciiName = row.file_name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  const stream = Readable.toWeb(createReadStream(fullPath)) as ReadableStream<Uint8Array>
  return new NextResponse(stream, {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Length': String(stat.size),
      'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(row.file_name)}`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
