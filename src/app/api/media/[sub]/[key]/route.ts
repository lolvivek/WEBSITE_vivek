import { promises as fs } from 'node:fs'
import { NextResponse } from 'next/server'
import { isValidStorageKey, safeStoragePath } from '@/lib/storage'

export const dynamic = 'force-dynamic'

const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
}

export async function GET(_req: Request, ctx: { params: Promise<{ sub: string; key: string }> }) {
  const { sub, key } = await ctx.params
  if (sub !== 'covers' && sub !== 'screenshots') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  if (!isValidStorageKey(key)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const ext = key.split('.').pop() || ''
  const type = TYPES[ext]
  if (!type) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    const data = await fs.readFile(safeStoragePath(sub, key))
    return new NextResponse(new Uint8Array(data), {
      status: 200,
      headers: {
        'Content-Type': type,
        'Content-Length': String(data.length),
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
      },
    })
  } catch {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
}
