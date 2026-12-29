import { cookies } from 'next/headers'
import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import {
  CHALLENGE_COOKIE,
  challengeCookieOptions,
  createSession,
  setSessionCookies,
  verifyChallengeToken,
} from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query, queryOne } from '@/lib/db'
import { checkLoginLock, recordLoginAttempt } from '@/lib/rate-limit'
import { decryptedTotpOrNull, hashRecoveryCode } from '@/lib/totp-secret'
import { verifyTotpCode as verifySecret } from '@/lib/totp'
import { codeSchema, firstIssue } from '@/lib/validation'

export const dynamic = 'force-dynamic'

export const POST = route(async (req) => {
  const ip = clientIp(req)
  const store = await cookies()
  const adminId = verifyChallengeToken(store.get(CHALLENGE_COOKIE)?.value)
  if (!adminId) throw new ApiError(401, 'Sign-in challenge expired. Enter your username and password again.')

  const parsed = codeSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))

  const admin = await queryOne<{
    id: string
    username: string
    totp_secret: string | null
    recovery_code_hashes: string[]
    is_active: boolean
  }>(`SELECT id, username, totp_secret, recovery_code_hashes, is_active FROM admins WHERE id = $1`, [adminId])
  if (!admin || !admin.is_active) throw new ApiError(401, 'Sign-in challenge is invalid')

  const lock = await checkLoginLock(admin.username, ip)
  if (lock.locked) {
    await recordLoginAttempt(admin.username, ip, false, 'locked')
    return json({ error: 'Too many failed attempts. Account is temporarily locked.' }, 429, {
      'Retry-After': String(lock.retryAfterSeconds),
    })
  }

  const { code } = parsed.data
  let method = 'totp'
  let verified = false
  const secret = decryptedTotpOrNull(admin.totp_secret)
  if (secret && verifySecret(secret, code)) {
    verified = true
  } else {
    const hash = hashRecoveryCode(code)
    const hashes = admin.recovery_code_hashes || []
    if (hashes.includes(hash)) {
      verified = true
      method = 'recovery_code'
      const remaining = hashes.filter((h) => h !== hash)
      await query(`UPDATE admins SET recovery_code_hashes = $2::jsonb, updated_at = now() WHERE id = $1`, [
        admin.id,
        JSON.stringify(remaining),
      ])
    }
  }

  if (!verified) {
    await recordLoginAttempt(admin.username, ip, false, 'bad_2fa')
    await writeAudit({
      adminId: admin.id,
      actor: admin.username,
      action: 'auth.2fa_failed',
      metadata: { reason: 'bad_code' },
      ip,
    })
    throw new ApiError(401, 'Invalid verification code')
  }

  store.set(CHALLENGE_COOKIE, '', { ...challengeCookieOptions(), maxAge: 0 })
  const session = await createSession(admin.id, req)
  await setSessionCookies(session.token, session.csrfToken)
  await recordLoginAttempt(admin.username, ip, true, method)
  await writeAudit({
    adminId: admin.id,
    actor: admin.username,
    action: 'auth.login',
    metadata: { method },
    ip,
  })
  return json({ ok: true, step: 'done' })
})
