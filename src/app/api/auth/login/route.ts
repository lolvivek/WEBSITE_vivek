import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import {
  CHALLENGE_COOKIE,
  challengeCookieOptions,
  countAdmins,
  createChallengeToken,
  createSession,
  setSessionCookies,
} from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { queryOne } from '@/lib/db'
import { hashPassword, verifyPassword } from '@/lib/password'
import { checkLoginLock, recordLoginAttempt } from '@/lib/rate-limit'
import { firstIssue, loginSchema } from '@/lib/validation'
import { cookies } from 'next/headers'

export const dynamic = 'force-dynamic'

let dummyHashPromise: Promise<string> | null = null
function dummyHash(): Promise<string> {
  if (!dummyHashPromise) dummyHashPromise = hashPassword('timing-equalisation-placeholder-value')
  return dummyHashPromise
}

export const POST = route(async (req) => {
  const ip = clientIp(req)
  const parsed = loginSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  const { username, password } = parsed.data

  if ((await countAdmins()) === 0) throw new ApiError(409, 'Setup has not been completed')

  const lock = await checkLoginLock(username, ip)
  if (lock.locked) {
    await recordLoginAttempt(username, ip, false, 'locked')
    return json(
      { error: 'Too many failed attempts. Account is temporarily locked.' },
      429,
      { 'Retry-After': String(lock.retryAfterSeconds) },
    )
  }

  const admin = await queryOne<{
    id: string
    username: string
    password_hash: string
    totp_enabled: boolean
    is_active: boolean
    password_changed_at: string
  }>(
    `SELECT id, username, password_hash, totp_enabled, is_active, password_changed_at
       FROM admins WHERE lower(username) = lower($1)`,
    [username],
  )

  const ok = admin ? await verifyPassword(admin.password_hash, password) : (await verifyPassword(await dummyHash(), password), false)
  if (!admin || !ok) {
    await recordLoginAttempt(username, ip, false, 'bad_password')
    await writeAudit({
      adminId: admin?.id ?? null,
      actor: username,
      action: 'auth.login_failed',
      metadata: { reason: 'bad_password' },
      ip,
    })
    throw new ApiError(401, 'Invalid username or password')
  }

  // Deactivated accounts get the same generic error as a wrong password.
  if (!admin.is_active) {
    await recordLoginAttempt(username, ip, false, 'inactive')
    await writeAudit({
      adminId: admin.id,
      actor: username,
      action: 'auth.login_failed',
      metadata: { reason: 'inactive' },
      ip,
    })
    throw new ApiError(401, 'Invalid username or password')
  }

  if (!admin.totp_enabled) {
    // Account without 2FA: complete login. The dashboard will force 2FA enrollment.
    const session = await createSession(admin.id, req)
    await setSessionCookies(session.token, session.csrfToken)
    await recordLoginAttempt(admin.username, ip, true, 'password_only')
    await writeAudit({
      adminId: admin.id,
      actor: admin.username,
      action: 'auth.login',
      metadata: { method: 'password_only' },
      ip,
    })
    return json({ ok: true, step: 'done' })
  }

  const store = await cookies()
  store.set(CHALLENGE_COOKIE, createChallengeToken(admin.id), challengeCookieOptions())
  return json({ ok: true, step: 'totp' })
})
