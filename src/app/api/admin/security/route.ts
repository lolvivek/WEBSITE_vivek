import { json, route } from '@/lib/api'
import { requireAuth } from '@/lib/auth'
import { query } from '@/lib/db'

export const dynamic = 'force-dynamic'

export const GET = route(async () => {
  const auth = await requireAuth('security.write')
  const [loginAttempts, auditLogs, sessions] = await Promise.all([
    query(
      `SELECT id, username, ip, success, reason, created_at::text AS created_at
         FROM login_attempts ORDER BY created_at DESC LIMIT 100`,
    ),
    query(
      `SELECT a.id, a.admin_id, a.actor, a.action, a.entity_type, a.entity_id, a.metadata, a.ip,
              a.created_at::text AS created_at
         FROM audit_logs a ORDER BY a.created_at DESC LIMIT 150`,
    ),
    query(
      `SELECT s.id, s.admin_id, ad.username, s.ip, s.user_agent,
              s.created_at::text AS created_at, s.last_seen_at::text AS last_seen_at,
              s.expires_at::text AS expires_at, (s.revoked_at IS NOT NULL) AS revoked
         FROM sessions s JOIN admins ad ON ad.id = s.admin_id
        ORDER BY s.last_seen_at DESC LIMIT 50`,
    ),
  ])
  return json({ loginAttempts, auditLogs, sessions, currentSessionId: auth.sessionId })
})
