import crypto from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'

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

export async function saveBuffer(sub: StorageSubdir, key: string, data: Buffer): Promise<void> {
  await ensureStorageDirs()
  const full = safeStoragePath(sub, key)
  await fs.writeFile(full, data, { mode: 0o640 })
}

export async function deleteStorageFile(sub: StorageSubdir, key: string): Promise<void> {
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
