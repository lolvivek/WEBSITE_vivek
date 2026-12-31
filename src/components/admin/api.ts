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
  const csrf = readCookie('hydra_csrf')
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

export interface UploadConfig {
  storageDriver: 'local' | 'blob'
  maxImageMb: number
  maxZipMb: number
}

let configCache: Promise<UploadConfig> | null = null

export function uploadConfig(): Promise<UploadConfig> {
  if (!configCache) {
    configCache = api<UploadConfig>('/api/admin/config').catch(() => ({
      storageDriver: 'local' as const,
      maxImageMb: 5,
      maxZipMb: 256,
    }))
  }
  return configCache
}

export interface BlobIntent {
  kind: 'cover' | 'screenshot' | 'version'
  projectId?: string
  downloadId?: string
  fileName: string
  fileSize: number
  caption?: string
  version?: string
  releaseDate?: string
  changelog?: string
}

// Vercel path: upload the file straight from the browser to the private
// Blob store with a server-issued token, then ask the server to validate
// the stored object and create the database row. The file never passes
// through a serverless function, so large ZIPs are not capped at 4.5 MB.
export async function uploadViaBlob<T = unknown>(file: File, intent: Omit<BlobIntent, 'fileName' | 'fileSize'>): Promise<T> {
  const subdir = intent.kind === 'version' ? 'downloads' : intent.kind === 'cover' ? 'covers' : 'screenshots'
  const ext = intent.kind === 'version' ? 'zip' : file.name.split('.').pop()?.toLowerCase() || ''
  const normalizedExt = ext === 'jpeg' ? 'jpg' : ext
  const pathname = `hydra/${subdir}/${crypto.randomUUID()}.${normalizedExt}`
  const { upload } = await import('@vercel/blob/client')
  await upload(pathname, file, {
    access: 'private',
    handleUploadUrl: '/api/admin/blob-upload',
    clientPayload: JSON.stringify({ ...intent, fileName: file.name, fileSize: file.size }),
    headers: { 'x-csrf-token': readCookie('hydra_csrf') },
    multipart: file.size > 8 * 1024 * 1024,
  })
  return api<T>('/api/admin/blob-upload/finalize', { method: 'POST', body: { pathname } })
}
