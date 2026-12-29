import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { countAdmins, createSession, setSessionCookies } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query } from '@/lib/db'
import { hashPassword, passwordProblem } from '@/lib/password'
import { checkSetupLimit, clearSetupFailures, recordSetupFailure } from '@/lib/rate-limit'
import { timingSafeEqualString } from '@/lib/totp'
import { firstIssue, setupSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

export const POST = route(async (req) => {
  const ip = clientIp(req)
  if (await countAdmins() > 0) throw new ApiError(409, 'Setup is already complete')
  if (!checkSetupLimit(ip)) throw new ApiError(429, 'Too many setup attempts. Try again later.')
  const configured = process.env.SETUP_TOKEN || ''
  if (configured.length < 16) throw new ApiError(503, 'Setup token is not configured on the server')

  const parsed = setupSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  const { setup_token, username, display_name, password } = parsed.data

  if (!timingSafeEqualString(setup_token, configured)) {
    recordSetupFailure(ip)
    await writeAudit({ action: 'admin.setup_failed', metadata: { reason: 'bad_setup_token' }, ip })
    throw new ApiError(401, 'Invalid setup token')
  }
  const problem = passwordProblem(password)
  if (problem) throw new ApiError(400, problem)

  // Re-check inside a transaction-like guard: only insert when no admin exists.
  const passwordHash = await hashPassword(password)
  const inserted = await query<{ id: string }>(
    `INSERT INTO admins (username, display_name, password_hash, role_id)
     SELECT $1, $2, $3, r.id FROM roles r
      WHERE r.name = 'owner' AND NOT EXISTS (SELECT 1 FROM admins)
     RETURNING id`,
    [username, display_name, passwordHash],
  )
  if (inserted.length === 0) throw new ApiError(409, 'Setup is already complete')
  clearSetupFailures(ip)

  const session = await createSession(inserted[0].id, req)
  await setSessionCookies(session.token, session.csrfToken)
  await writeAudit({
    adminId: inserted[0].id,
    actor: username,
    action: 'admin.setup',
    entityType: 'admin',
    entityId: inserted[0].id,
    ip,
  })
  return json({ ok: true })
})
