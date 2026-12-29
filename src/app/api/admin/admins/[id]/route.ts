import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { assertCsrf, requireAuth, revokeAllSessionsForAdmin } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { listAdmins } from '@/lib/admins'
import { query, queryOne } from '@/lib/db'
import { adminUpdateSchema, firstIssue } from '@/lib/validation'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Target = { id: string; username: string; is_active: boolean; role: 'owner' | 'editor' }

// Owner-only: change an admin's role and/or deactivate/reactivate the account.
export const PATCH = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const auth = await requireAuth('security.write')
  assertCsrf(req, auth)
  const { id } = await ctx.params
  if (!UUID.test(id)) throw new ApiError(400, 'Invalid admin id')

  const target = await queryOne<Target>(
    `SELECT a.id, a.username, a.is_active, r.name AS role
       FROM admins a JOIN roles r ON r.id = a.role_id WHERE a.id = $1`,
    [id],
  )
  if (!target) throw new ApiError(404, 'Admin not found')

  const parsed = adminUpdateSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  const { role, is_active } = parsed.data

  // An owner cannot lock themselves out or remove their own owner role.
  if (target.id === auth.admin.id) {
    if (role !== undefined && role !== target.role) throw new ApiError(409, 'You cannot change your own role')
    if (is_active === false) throw new ApiError(409, 'You cannot deactivate your own account')
  }

  // Never remove the last active owner (defence against concurrent changes).
  const removesOwner = target.role === 'owner' && target.is_active && ((role !== undefined && role !== 'owner') || is_active === false)
  if (removesOwner) {
    const others = await queryOne<{ n: string }>(
      `SELECT count(*) AS n FROM admins a JOIN roles r ON r.id = a.role_id
        WHERE r.name = 'owner' AND a.is_active AND a.id <> $1`,
      [target.id],
    )
    if (Number(others?.n || 0) === 0) throw new ApiError(409, 'At least one active owner is required')
  }

  const ip = clientIp(req)
  if (role !== undefined && role !== target.role) {
    await query(`UPDATE admins SET role_id = (SELECT id FROM roles WHERE name = $2), updated_at = now() WHERE id = $1`, [id, role])
    await writeAudit({
      adminId: auth.admin.id,
      actor: auth.admin.username,
      action: 'admin.role_change',
      entityType: 'admin',
      entityId: id,
      metadata: { username: target.username, from: target.role, to: role },
      ip,
    })
  }
  if (is_active !== undefined && is_active !== target.is_active) {
    if (is_active) {
      await query(`UPDATE admins SET is_active = true, deactivated_at = NULL, updated_at = now() WHERE id = $1`, [id])
      await writeAudit({
        adminId: auth.admin.id,
        actor: auth.admin.username,
        action: 'admin.reactivate',
        entityType: 'admin',
        entityId: id,
        metadata: { username: target.username },
        ip,
      })
    } else {
      await query(`UPDATE admins SET is_active = false, deactivated_at = now(), updated_at = now() WHERE id = $1`, [id])
      await revokeAllSessionsForAdmin(id)
      await writeAudit({
        adminId: auth.admin.id,
        actor: auth.admin.username,
        action: 'admin.deactivate',
        entityType: 'admin',
        entityId: id,
        metadata: { username: target.username },
        ip,
      })
    }
  }

  const admins = await listAdmins()
  return json({ admin: admins.find((a) => a.id === id) })
})
