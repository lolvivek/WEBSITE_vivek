'use client'

export function readCookie(name: string): string {
  if (typeof document === 'undefined') return ''
  const item = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))
  return item ? decodeURIComponent(item.slice(name.length + 1)) : ''
}

type ApiOptions = {
  method?: string
  body?: unknown
  formData?: FormData
  rawBody?: BodyInit
  headers?: Record<string, string>
}

export async function api<T = unknown>(url: string, options: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = { ...(options.headers || {}) }
  const csrf = readCookie('hub_csrf')
  if (csrf) headers['x-csrf-token'] = csrf
  let body: BodyInit | undefined
  if (options.formData) {
    body = options.formData
  } else if (options.rawBody !== undefined) {
    body = options.rawBody
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(options.body)
  }
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body,
    credentials: 'same-origin',
    cache: 'no-store',
  })
  let data: { error?: string } & Record<string, unknown> = {}
  try {
    data = await res.json()
  } catch {
    /* non-JSON response */
  }
  if (res.status === 401) {
    window.location.reload()
    throw new Error(data?.error || 'Session expired')
  }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`)
  return data as T
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong'
}
