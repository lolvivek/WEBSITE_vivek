import { clientIp, json, route } from '@/lib/api'
import { assertCsrf, clearSessionCookies, getSession, revokeSession } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

export const POST = route(async (req) => {
  const auth = await getSession()
  if (auth) {
    assertCsrf(req, auth)
    await revokeSession(auth.sessionId)
    await writeAudit({
      adminId: auth.admin.id,
      actor: auth.admin.username,
      action: 'auth.logout',
      ip: clientIp(req),
    })
  }
  await clearSessionCookies()
  return json({ ok: true })
})
