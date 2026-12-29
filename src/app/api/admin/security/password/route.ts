import { clientIp, ApiError, json, readJson, route } from '@/lib/api'
import {
  assertCsrf,
  createSession,
  requireAuth,
  revokeAllSessionsForAdmin,
  setSessionCookies,
} from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query, queryOne } from '@/lib/db'
import { hashPassword, passwordProblem, verifyPassword } from '@/lib/password'
import { firstIssue, passwordChangeSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

export const POST = route(async (req) => {
  const auth = await requireAuth('security.write')
  assertCsrf(req, auth)
  const parsed = passwordChangeSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  const { current_password, new_password } = parsed.data
  if (current_password === new_password) throw new ApiError(400, 'New password must be different from the current password')
  const problem = passwordProblem(new_password)
  if (problem) throw new ApiError(400, problem)

  const row = await queryOne<{ password_hash: string }>(`SELECT password_hash FROM admins WHERE id = $1`, [auth.admin.id])
  if (!row || !(await verifyPassword(row.password_hash, current_password))) {
    await writeAudit({
      adminId: auth.admin.id,
      actor: auth.admin.username,
      action: 'admin.password_change_failed',
      ip: clientIp(req),
    })
    throw new ApiError(401, 'Current password is incorrect')
  }
  const hash = await hashPassword(new_password)
  await query(`UPDATE admins SET password_hash = $2, password_changed_at = now(), updated_at = now() WHERE id = $1`, [
    auth.admin.id,
    hash,
  ])
  // Invalidate every session, then issue a fresh one for this browser.
  await revokeAllSessionsForAdmin(auth.admin.id)
  const session = await createSession(auth.admin.id, req)
  await setSessionCookies(session.token, session.csrfToken)
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'admin.password_change',
    entityType: 'admin',
    entityId: auth.admin.id,
    metadata: { sessions_revoked: 'all' },
    ip: clientIp(req),
  })
  return json({ ok: true, csrfToken: session.csrfToken })
})
