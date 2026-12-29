import { query } from './db'

export interface AdminRow {
  id: string
  username: string
  display_name: string
  role: 'owner' | 'editor'
  is_active: boolean
  totp_enabled: boolean
  created_at: string
  last_login_at: string | null
}

// Safe admin list for the dashboard: no hashes, TOTP secrets or recovery codes.
export async function listAdmins(): Promise<AdminRow[]> {
  return query<AdminRow>(
    `SELECT a.id, a.username, a.display_name, r.name AS role, a.is_active, a.totp_enabled,
            a.created_at::text AS created_at,
            (SELECT max(l.created_at)::text FROM login_attempts l
              WHERE lower(l.username) = lower(a.username) AND l.success = true) AS last_login_at
       FROM admins a JOIN roles r ON r.id = a.role_id
      ORDER BY a.created_at ASC, a.username ASC`,
  )
}
