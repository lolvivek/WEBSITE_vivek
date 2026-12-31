import crypto from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { storageDriver } from './env'

// Storage abstraction: one codebase, two deployment targets.
//   local (Oracle/Docker, local dev): private directory outside the webroot.
//   blob  (Vercel): private Vercel Blob store. Objects are never public;
//          every read goes through a route handler that checks the database
//          first (published-only downloads, media keys), then streams.
// Database rows keep storing the same random storage_key on both targets;
// the Blob pathname is derived from it as hydra/<subdir>/<key>.

export type StorageSubdir = 'covers' | 'screenshots' | 'downloads' | 'tmp'

export function storageRoot(): string {
  return path.resolve(process.env.STORAGE_DIR || path.join(process.cwd(), '.storage'))
}

export function subdirPath(sub: StorageSubdir): string {
  return path.join(storageRoot(), sub)
}

export async function ensureStorageDirs() {
  for (const sub of ['covers', 'screenshots', 'downloads', 'tmp'] as StorageSubdir[]) {
    await fs.mkdir(subdirPath(sub), { recursive: true })
  }
}

const KEY_RE = /^[a-f0-9-]{36}(\.[a-z0-9]{1,6})?$/

export function isValidStorageKey(key: string): boolean {
  return KEY_RE.test(key)
}

// Resolves a storage key inside a fixed subdirectory. Rejects traversal.
export function safeStoragePath(sub: StorageSubdir, key: string): string {
  if (!isValidStorageKey(key)) throw new Error('Invalid storage key')
  const base = path.resolve(subdirPath(sub))
  const full = path.resolve(base, key)
  if (!full.startsWith(base + path.sep)) throw new Error('Invalid storage key')
  return full
}

export function randomStorageKey(ext: string): string {
  return `${crypto.randomUUID()}${ext ? `.${ext}` : ''}`
}


export function blobPathname(sub: StorageSubdir, key: string): string {
  if (!isValidStorageKey(key)) throw new Error('Invalid storage key')
  return `hydra/${sub}/${key}`
}

const BLOB_PATHNAME_RE = /^hydra\/(covers|screenshots|downloads)\/([a-f0-9-]{36}\.[a-z0-9]{1,6})$/

export function parseBlobPathname(pathname: string): { sub: StorageSubdir; key: string } | null {
  const match = BLOB_PATHNAME_RE.exec(pathname)
  if (!match) return null
  return { sub: match[1] as StorageSubdir, key: match[2] }
}

// Test-only Blob stand-in. Enabled only when HYDRA_BLOB_MOCK_DIR is set,
// which must never happen on Vercel or Oracle. It lets the test suite drive
// the real token, finalize, download and media routes without a Vercel
// account, storing mock objects as files under that directory.
export function blobMockDir(): string | null {
  const dir = (process.env.HYDRA_BLOB_MOCK_DIR || '').trim()
  return dir ? path.resolve(dir) : null
}

function mockObjectPath(pathname: string): string {
  const parsed = parseBlobPathname(pathname)
  if (!parsed) throw new Error('Invalid blob pathname')
  const root = blobMockDir()
  if (!root) throw new Error('Blob mock is not enabled')
  return path.join(root, parsed.sub, parsed.key)
}

export interface StoredObject {
  size: number
  stream: ReadableStream<Uint8Array>
}

// Reads one private Blob object as a stream. Returns null when missing.
export async function readBlobObject(pathname: string): Promise<StoredObject | null> {
  if (blobMockDir()) {
    try {
      const full = mockObjectPath(pathname)
      const stat = await fs.stat(full)
      const { createReadStream } = await import('node:fs')
      const { Readable } = await import('node:stream')
      return {
        size: stat.size,
        stream: Readable.toWeb(createReadStream(full)) as ReadableStream<Uint8Array>,
      }
    } catch {
      return null
    }
  }
  const { get } = await import('@vercel/blob')
  const result = await get(pathname, { access: 'private', useCache: false })
  if (!result || result.statusCode !== 200 || !result.stream) return null
  return { size: result.blob.size, stream: result.stream }
}

export async function blobObjectSize(pathname: string): Promise<number | null> {
  if (blobMockDir()) {
    try {
      const stat = await fs.stat(mockObjectPath(pathname))
      return stat.size
    } catch {
      return null
    }
  }
  const { head } = await import('@vercel/blob')
  try {
    const meta = await head(pathname)
    return meta.size
  } catch {
    return null
  }
}

export async function deleteBlobObject(pathname: string): Promise<void> {
  if (blobMockDir()) {
    await fs.unlink(mockObjectPath(pathname)).catch(() => {})
    return
  }
  const { del } = await import('@vercel/blob')
  await del(pathname)
}

// Mock-only write used by the test upload endpoint. Real Blob writes happen
// browser-to-Blob with a server-issued client token, never through here.
export async function writeMockBlobObject(pathname: string, data: Buffer): Promise<void> {
  const full = mockObjectPath(pathname)
  await fs.mkdir(path.dirname(full), { recursive: true })
  await fs.writeFile(full, data, { mode: 0o640 })
}

export async function saveBuffer(sub: StorageSubdir, key: string, data: Buffer): Promise<void> {
  if (storageDriver() === 'blob') {
    const pathname = blobPathname(sub, key)
    if (blobMockDir()) {
      await writeMockBlobObject(pathname, data)
      return
    }
    const { put } = await import('@vercel/blob')
    await put(pathname, data, { access: 'private', addRandomSuffix: false })
    return
  }
  await ensureStorageDirs()
  const full = safeStoragePath(sub, key)
  await fs.writeFile(full, data, { mode: 0o640 })
}

export async function deleteStorageFile(sub: StorageSubdir, key: string): Promise<void> {
  if (storageDriver() === 'blob') {
    if (!isValidStorageKey(key)) return
    await deleteBlobObject(blobPathname(sub, key)).catch(() => {})
    return
  }
  try {
    await fs.unlink(safeStoragePath(sub, key))
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code !== 'ENOENT') throw err
  }
}

export type ImageType = 'png' | 'jpg' | 'webp'

export function detectImageType(buf: Buffer): ImageType | null {
  if (buf.length < 12) return null
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return 'png'
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg'
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp'
  return null
}

export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() || ''
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[^A-Za-z0-9._ ()-]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 120)
  return cleaned || 'download.zip'
}

export function mediaUrl(sub: 'covers' | 'screenshots', key: string): string {
  return `/api/media/${sub}/${key}`
}

export function keyFromMediaUrl(sub: 'covers' | 'screenshots', url: string | null): string | null {
  if (!url) return null
  const prefix = `/api/media/${sub}/`
  if (!url.startsWith(prefix)) return null
  const key = url.slice(prefix.length)
  return isValidStorageKey(key) ? key : null
}
