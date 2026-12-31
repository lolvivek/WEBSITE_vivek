export function adminPath(): string | null {
  const value = (process.env.ADMIN_PATH || '').trim().toLowerCase()
  if (!/^[a-z0-9][a-z0-9-]{7,63}$/.test(value)) return null
  if (value === 'admin' || value === 'administrator' || value === 'dashboard' || value === 'manage') return null
  return value
}

export function cookieSecure(): boolean {
  return process.env.COOKIE_SECURE === 'true'
}

export function sessionIdleMinutes(): number {
  return Math.max(5, Number(process.env.SESSION_IDLE_MINUTES || 30))
}

export function sessionAbsoluteHours(): number {
  return Math.max(1, Number(process.env.SESSION_ABSOLUTE_HOURS || 12))
}

export function maxImageBytes(): number {
  return Math.max(1, Number(process.env.MAX_IMAGE_MB || 5)) * 1024 * 1024
}

export function maxZipBytes(): number {
  return Math.max(1, Number(process.env.MAX_ZIP_MB || 256)) * 1024 * 1024
}

export function appSecret(): string {
  const value = process.env.APP_SECRET
  if (!value || value.length < 16) throw new Error('APP_SECRET is not configured')
  return value
}

// ---- Deployment target -------------------------------------------------
// One codebase, two targets:
//   STORAGE_DRIVER=local  Oracle/Docker (also local dev): private dir on disk.
//   STORAGE_DRIVER=blob   Vercel: private Vercel Blob store, direct uploads.
// Default is local, except on Vercel where the filesystem is temporary, so
// blob is the safe default there. An explicit value always wins.
export type StorageDriver = 'local' | 'blob'

export function storageDriver(): StorageDriver {
  const value = (process.env.STORAGE_DRIVER || '').trim().toLowerCase()
  if (value === 'blob') return 'blob'
  if (value === 'local') return 'local'
  return process.env.VERCEL ? 'blob' : 'local'
}

export function isVercel(): boolean {
  return Boolean(process.env.VERCEL)
}

// ZIP cap per target. Oracle keeps the full MAX_ZIP_MB (default 256 MB).
// On Vercel the finalize step streams the stored object back through a
// function to hash and validate it, and the Hobby Blob store holds 1 GB
// total, so the cap is 100 MB there. Validation itself is not weakened.
export const VERCEL_MAX_ZIP_MB = 100

export function effectiveMaxZipBytes(): number {
  const configured = maxZipBytes()
  if (storageDriver() === 'blob') {
    return Math.min(configured, VERCEL_MAX_ZIP_MB * 1024 * 1024)
  }
  return configured
}

export function uploadLimits() {
  return {
    storageDriver: storageDriver(),
    maxImageMb: Math.round(maxImageBytes() / 1024 / 1024),
    maxZipMb: Math.round(effectiveMaxZipBytes() / 1024 / 1024),
  }
}
