import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { getSession } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { query, queryOne } from '@/lib/db'
import { decryptSecret, encryptSecret, generateRecoveryCodes, newTotpSecret, totpQrDataUrl, totpUri, verifyTotpCode } from '@/lib/totp'
import { codeSchema, firstIssue } from '@/lib/validation'

export const dynamic = 'force-dynamic'

// Used right after first-admin setup (and whenever 2FA is not yet enabled).
// Requires a valid session but does not require 2FA to be enabled yet.
export const POST = route(async (req) => {
  const auth = await getSession()
  if (!auth) throw new ApiError(401, 'Authentication required')
  if (auth.admin.totp_enabled) throw new ApiError(409, 'Two-factor authentication is already enabled')

  const body = (await readJson(req)) as { action?: string; code?: string }
  if (body.action === 'begin') {
    const secret = newTotpSecret()
    await query(`UPDATE admins SET totp_secret = $2, totp_enabled = false, updated_at = now() WHERE id = $1`, [
      auth.admin.id,
      encryptSecret(secret),
    ])
    const uri = totpUri(secret, auth.admin.username)
    const qr = await totpQrDataUrl(uri)
    return json({ secret, uri, qr })
  }

  if (body.action === 'confirm') {
    const parsed = codeSchema.safeParse({ code: body.code ?? '' })
    if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
    const row = await queryOne<{ totp_secret: string | null }>(`SELECT totp_secret FROM admins WHERE id = $1`, [auth.admin.id])
    if (!row?.totp_secret) throw new ApiError(400, 'Start enrollment first')
    let secret: string
    try {
      secret = decryptSecret(row.totp_secret)
    } catch {
      throw new ApiError(400, 'Start enrollment first')
    }
    if (!verifyTotpCode(secret, parsed.data.code)) throw new ApiError(400, 'Code is not valid. Check the clock on your device and try again.')
    const { codes, hashes } = generateRecoveryCodes()
    await query(
      `UPDATE admins SET totp_enabled = true, recovery_code_hashes = $2::jsonb, updated_at = now() WHERE id = $1`,
      [auth.admin.id, JSON.stringify(hashes)],
    )
    await writeAudit({
      adminId: auth.admin.id,
      actor: auth.admin.username,
      action: 'admin.2fa_enabled',
      entityType: 'admin',
      entityId: auth.admin.id,
      ip: clientIp(req),
    })
    return json({ ok: true, recovery_codes: codes })
  }

  throw new ApiError(400, 'Unknown action')
})
