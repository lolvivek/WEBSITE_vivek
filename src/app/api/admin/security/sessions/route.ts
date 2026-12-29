import { clientIp, json, route } from '@/lib/api'
import { assertCsrf, requireAuth, revokeAllSessionsForAdmin } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

// Revoke all other sessions of the current administrator.
export const DELETE = route(async (req) => {
  const auth = await requireAuth('security.write')
  assertCsrf(req, auth)
  await revokeAllSessionsForAdmin(auth.admin.id, auth.sessionId)
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'session.revoke_others',
    entityType: 'admin',
    entityId: auth.admin.id,
    ip: clientIp(req),
  })
  return json({ ok: true })
})
