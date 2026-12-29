import { NextResponse } from 'next/server'

export class ApiError extends Error {
  status: number
  headers?: Record<string, string>
  constructor(status: number, message: string, headers?: Record<string, string>) {
    super(message)
    this.status = status
    this.headers = headers
  }
}

export function json(data: unknown, status = 200, headers?: Record<string, string>) {
  return NextResponse.json(data, { status, headers })
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first && first.length <= 64) return first
  }
  const real = req.headers.get('x-real-ip')
  if (real && real.length <= 64) return real.trim()
  return 'unknown'
}

// Rejects cross-site browser requests. Requests without an Origin header
// (server-to-server, curl) still need a valid session cookie + CSRF token.
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get('origin')
  if (!origin) return
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host')
  if (!host) throw new ApiError(403, 'Origin check failed')
  let originHost: string
  try {
    originHost = new URL(origin).host
  } catch {
    throw new ApiError(403, 'Origin check failed')
  }
  if (originHost !== host) throw new ApiError(403, 'Cross-origin request rejected')
}

export async function readJson(req: Request): Promise<unknown> {
  const length = Number(req.headers.get('content-length') || 0)
  if (length > 512 * 1024) throw new ApiError(413, 'Request body is too large')
  const text = await req.text()
  if (text.length > 512 * 1024) throw new ApiError(413, 'Request body is too large')
  if (!text) return {}
  try {
    return JSON.parse(text)
  } catch {
    throw new ApiError(400, 'Request body is not valid JSON')
  }
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>

export function route<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      assertSameOrigin(req)
      return await handler(req, ctx)
    } catch (err) {
      if (err instanceof ApiError) {
        return NextResponse.json({ error: err.message }, { status: err.status, headers: err.headers })
      }
      console.error('[api] unhandled error:', err instanceof Error ? err.message : err)
      return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }
  }
}
