import { ApiError, clientIp, json, route } from '@/lib/api'
import { assertCsrf, requireAuth, revokeSession } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { queryOne } from '@/lib/db'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const DELETE = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const auth = await requireAuth('security.write')
  assertCsrf(req, auth)
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid session id')
  if (id === auth.sessionId) throw new ApiError(400, 'Use log out to end the current session')
  const session = await queryOne<{ id: string; admin_id: string }>(`SELECT id, admin_id FROM sessions WHERE id = $1`, [id])
  if (!session) throw new ApiError(404, 'Session not found')
  if (session.admin_id !== auth.admin.id) throw new ApiError(403, 'You can only end your own sessions')
  await revokeSession(id)
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'session.revoke',
    entityType: 'session',
    entityId: id,
    ip: clientIp(req),
  })
  return json({ ok: true })
})
