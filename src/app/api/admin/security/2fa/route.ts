import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query, queryOne } from '@/lib/db'
import { verifyPassword } from '@/lib/password'
import { generateRecoveryCodes, verifyTotpCode } from '@/lib/totp'
import { decryptedTotpOrNull } from '@/lib/totp-secret'
import { firstIssue, twoFactorDisableSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

// Disable 2FA or regenerate recovery codes. Both require password + current TOTP code.
export const POST = route(async (req) => {
  const auth = await requireAuth('security.write')
  assertCsrf(req, auth)
  const body = (await readJson(req)) as Record<string, unknown>
  const action = body.action

  if (action === 'regenerate') {
    const parsed = twoFactorDisableSchema.safeParse(body)
    if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
    const { password, code } = parsed.data
    const row = await queryOne<{ password_hash: string; totp_secret: string | null }>(
      `SELECT password_hash, totp_secret FROM admins WHERE id = $1`, [auth.admin.id])
    const secret = decryptedTotpOrNull(row?.totp_secret ?? null)
    if (!row || !secret || !(await verifyPassword(row.password_hash, password)) || !verifyTotpCode(secret, code)) {
      throw new ApiError(401, 'Password or verification code is incorrect')
    }
    const { codes, hashes } = generateRecoveryCodes()
    await query(`UPDATE admins SET recovery_code_hashes = $2::jsonb, updated_at = now() WHERE id = $1`, [
      auth.admin.id, JSON.stringify(hashes)])
    await writeAudit({
      adminId: auth.admin.id,
      actor: auth.admin.username,
      action: 'admin.2fa_recovery_regenerated',
      entityType: 'admin',
      entityId: auth.admin.id,
      ip: clientIp(req),
    })
    return json({ ok: true, recovery_codes: codes })
  }

  if (action === 'disable') {
    const parsed = twoFactorDisableSchema.safeParse(body)
    if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
    const { password, code } = parsed.data
    const row = await queryOne<{ password_hash: string; totp_secret: string | null }>(
      `SELECT password_hash, totp_secret FROM admins WHERE id = $1`, [auth.admin.id])
    const secret = decryptedTotpOrNull(row?.totp_secret ?? null)
    if (!row || !secret || !(await verifyPassword(row.password_hash, password)) || !verifyTotpCode(secret, code)) {
      throw new ApiError(401, 'Password or verification code is incorrect')
    }
    await query(
      `UPDATE admins SET totp_enabled = false, totp_secret = NULL, recovery_code_hashes = '[]'::jsonb, updated_at = now() WHERE id = $1`,
      [auth.admin.id],
    )
    await writeAudit({
      adminId: auth.admin.id,
      actor: auth.admin.username,
      action: 'admin.2fa_disabled',
      entityType: 'admin',
      entityId: auth.admin.id,
      ip: clientIp(req),
    })
    return json({ ok: true })
  }

  throw new ApiError(400, 'Unknown action')
})
