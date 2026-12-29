import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { listAdmins } from '@/lib/admins'
import { query, queryOne } from '@/lib/db'
import { hashPassword, passwordProblem } from '@/lib/password'
import { adminCreateSchema, firstIssue } from '@/lib/validation'

export const dynamic = 'force-dynamic'

// Owner-only administration of admin accounts.
export const GET = route(async () => {
  await requireAuth('security.write')
  return json({ admins: await listAdmins() })
})

export const POST = route(async (req) => {
  const auth = await requireAuth('security.write')
  assertCsrf(req, auth)
  const parsed = adminCreateSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  const { username, display_name, password, role } = parsed.data
  const problem = passwordProblem(password)
  if (problem) throw new ApiError(400, problem)

  const existing = await queryOne(`SELECT 1 FROM admins WHERE lower(username) = lower($1)`, [username])
  if (existing) throw new ApiError(409, 'An admin with this username already exists')

  const passwordHash = await hashPassword(password)
  const rows = await query<{ id: string }>(
    `INSERT INTO admins (username, display_name, password_hash, role_id)
     SELECT $1, $2, $3, r.id FROM roles r WHERE r.name = $4
     RETURNING id`,
    [username, display_name, passwordHash, role],
  )
  if (rows.length === 0) throw new ApiError(400, 'Unknown role')

  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'admin.create',
    entityType: 'admin',
    entityId: rows[0].id,
    metadata: { username, role },
    ip: clientIp(req),
  })
  const admins = await listAdmins()
  return json({ admin: admins.find((a) => a.id === rows[0].id) }, 201)
})
