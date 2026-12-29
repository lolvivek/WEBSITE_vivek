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
