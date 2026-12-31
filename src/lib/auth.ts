import crypto from 'node:crypto'
import { cookies } from 'next/headers'
import { query, queryOne } from './db'
import { ApiError, clientIp } from './api'
import { cookieSecure, sessionAbsoluteHours, sessionIdleMinutes } from './env'
import { timingSafeEqualString } from './totp'

export const SESSION_COOKIE = 'hydra_session'
export const CSRF_COOKIE = 'hydra_csrf'
export const CHALLENGE_COOKIE = 'hydra_2fa'

export interface Admin {
  id: string
  username: string
  display_name: string
  role: string
  permissions: string[]
  totp_enabled: boolean
  has_totp_secret: boolean
}

export interface AuthContext {
  admin: Admin
  sessionId: string
  csrfToken: string
}

export function newToken(): string {
  return crypto.randomBytes(32).toString('hex')
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

export function generateCsrfToken(): string {
  return crypto.randomBytes(32).toString('hex')
}

export function sessionCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: 'lax' as const,
    path: '/',
    maxAge: maxAgeSeconds,
  }
}

export function csrfCookieOptions() {
  return {
    httpOnly: false,
    secure: cookieSecure(),
    sameSite: 'strict' as const,
    path: '/',
    maxAge: sessionAbsoluteHours() * 3600,
  }
}

export async function countAdmins(): Promise<number> {
  const row = await queryOne<{ n: string }>('SELECT count(*) AS n FROM admins')
  return Number(row?.n || 0)
}

export async function createSession(adminId: string, req: Request): Promise<{ token: string; csrfToken: string; sessionId: string }> {
  const token = newToken()
  const csrfToken = generateCsrfToken()
  const ip = clientIp(req)
  const userAgent = (req.headers.get('user-agent') || '').slice(0, 300)
  const row = await queryOne<{ id: string }>(
    `INSERT INTO sessions (admin_id, token_hash, csrf_token, ip, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + ($6 || ' hours')::interval)
     RETURNING id`,
    [adminId, hashToken(token), csrfToken, ip, userAgent, String(sessionAbsoluteHours())],
  )
  return { token, csrfToken, sessionId: row!.id }
}

export async function setSessionCookies(token: string, csrfToken: string, csrfHeaderValue?: string) {
  const store = await cookies()
  const maxAge = sessionAbsoluteHours() * 3600
  store.set(SESSION_COOKIE, token, sessionCookieOptions(maxAge))
  store.set(CSRF_COOKIE, csrfHeaderValue ?? csrfToken, csrfCookieOptions())
}

export async function clearSessionCookies() {
  const store = await cookies()
  store.set(SESSION_COOKIE, '', { ...sessionCookieOptions(0), maxAge: 0 })
  store.set(CSRF_COOKIE, '', { ...csrfCookieOptions(), maxAge: 0 })
}

// Returns the current authenticated session or null. Applies absolute expiry,
// inactivity timeout, revocation and 2FA-enrollment state.
export async function getSession(): Promise<AuthContext | null> {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null
  const row = await queryOne<{
    session_id: string
    csrf_token: string
    valid: boolean
    idle: boolean
    admin_active: boolean
    admin_id: string
    username: string
    display_name: string
    totp_enabled: boolean
    has_totp_secret: boolean
    role: string
    permissions: string[]
    last_seen_old: boolean
  }>(
    `SELECT s.id AS session_id, s.csrf_token,
            (s.revoked_at IS NULL AND s.expires_at > now()
              AND s.last_seen_at > now() - ($2 || ' minutes')::interval
              AND a.is_active) AS valid,
            (s.last_seen_at <= now() - ($2 || ' minutes')::interval) AS idle,
            a.is_active AS admin_active,
            (s.last_seen_at < now() - interval '60 seconds') AS last_seen_old,
            a.id AS admin_id, a.username, a.display_name, a.totp_enabled,
            (a.totp_secret IS NOT NULL) AS has_totp_secret,
            r.name AS role, r.permissions
       FROM sessions s
       JOIN admins a ON a.id = s.admin_id
       JOIN roles r ON r.id = a.role_id
      WHERE s.token_hash = $1`,
    [hashToken(token), String(sessionIdleMinutes())],
  )
  if (!row) return null
  if (!row.valid) {
    if (row.idle || !row.admin_active) {
      await query('UPDATE sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [row.session_id])
    }
    return null
  }
  if (row.last_seen_old) {
    await query('UPDATE sessions SET last_seen_at = now() WHERE id = $1', [row.session_id])
  }
  return {
    admin: {
      id: row.admin_id,
      username: row.username,
      display_name: row.display_name,
      role: row.role,
      permissions: row.permissions || [],
      totp_enabled: row.totp_enabled,
      has_totp_secret: row.has_totp_secret,
    },
    sessionId: row.session_id,
    csrfToken: row.csrf_token,
  }
}

export async function revokeSession(sessionId: string) {
  await query('UPDATE sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [sessionId])
}

export async function revokeAllSessionsForAdmin(adminId: string, exceptSessionId?: string) {
  await query(
    `UPDATE sessions SET revoked_at = now()
      WHERE admin_id = $1 AND revoked_at IS NULL AND ($2::uuid IS NULL OR id <> $2::uuid)`,
    [adminId, exceptSessionId ?? null],
  )
}

// Session (not just cookie) is checked. Returns 401 when unauthenticated,
// 403 when authenticated but lacking permission or pending 2FA enrollment.
export async function requireAuth(permission?: string): Promise<AuthContext> {
  const auth = await getSession()
  if (!auth) throw new ApiError(401, 'Authentication required')
  if (!auth.admin.totp_enabled) throw new ApiError(403, 'Two-factor authentication must be enabled first')
  if (permission) {
    const perms = auth.admin.permissions
    if (!perms.includes('*') && !perms.includes(permission)) {
      throw new ApiError(403, 'You do not have permission for this action')
    }
  }
  return auth
}

export function assertCsrf(req: Request, auth: AuthContext) {
  const header = req.headers.get('x-csrf-token')
  const cookieStore = req.headers.get('cookie') || ''
  const cookieValue = cookieStore
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${CSRF_COOKIE}=`))
    ?.slice(CSRF_COOKIE.length + 1)
  if (!header || !cookieValue) throw new ApiError(403, 'CSRF token missing')
  if (!timingSafeEqualString(header, auth.csrfToken) || !timingSafeEqualString(cookieValue, auth.csrfToken)) {
    throw new ApiError(403, 'CSRF token invalid')
  }
}

// ---- Short-lived 2FA challenge cookie (signed, HttpOnly) ----
function challengeSig(payload: string): string {
  const secret = process.env.APP_SECRET || ''
  return crypto.createHmac('sha256', secret).update(payload).digest('hex')
}

export function createChallengeToken(adminId: string): string {
  const payload = `${adminId}.${Date.now() + 5 * 60 * 1000}.${crypto.randomBytes(8).toString('hex')}`
  return `${payload}.${challengeSig(payload)}`
}

export function verifyChallengeToken(token: string | undefined): string | null {
  if (!token) return null
  const parts = token.split('.')
  if (parts.length !== 4) return null
  const payload = parts.slice(0, 3).join('.')
  if (!timingSafeEqualString(parts[3], challengeSig(payload))) return null
  const expires = Number(parts[1])
  if (!Number.isFinite(expires) || expires < Date.now()) return null
  return parts[0]
}

export function challengeCookieOptions() {
  return {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: 'strict' as const,
    path: '/',
    maxAge: 300,
  }
}
