// Operator recovery tool. Run on the server with access to the environment:
//   node --env-file=.env scripts/reset-admin.mjs <username> [--disable-2fa]
//   docker compose run --rm migrate node scripts/reset-admin.mjs <username> [--disable-2fa]
// Generates a new random password (or uses NEW_ADMIN_PASSWORD), revokes every
// session and prints the password once. Optionally disables 2FA so the admin
// must enroll again at next sign-in. All changes are written to the audit log.
import crypto from 'node:crypto'
import pg from 'pg'
import { hash } from '@node-rs/argon2'

const args = process.argv.slice(2)
const username = args.find((a) => !a.startsWith('--'))
const disable2fa = args.includes('--disable-2fa')

if (!username) {
  console.error('Usage: node scripts/reset-admin.mjs <username> [--disable-2fa]')
  process.exit(1)
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Use --env-file=.env')
  process.exit(1)
}

const password = process.env.NEW_ADMIN_PASSWORD || `${crypto.randomBytes(18).toString('base64url')}aA1!`

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
try {
  const admin = (await client.query(`SELECT id, username FROM admins WHERE lower(username) = lower($1)`, [username])).rows[0]
  if (!admin) {
    console.error(`Admin "${username}" not found.`)
    process.exit(1)
  }
  const passwordHash = await hash(password, { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 })
  await client.query('BEGIN')
  if (disable2fa) {
    await client.query(
      `UPDATE admins SET password_hash = $2, password_changed_at = now(), totp_enabled = false,
              totp_secret = NULL, recovery_code_hashes = '[]'::jsonb, updated_at = now() WHERE id = $1`,
      [admin.id, passwordHash],
    )
  } else {
    await client.query(
      `UPDATE admins SET password_hash = $2, password_changed_at = now(), updated_at = now() WHERE id = $1`,
      [admin.id, passwordHash],
    )
  }
  await client.query(`UPDATE sessions SET revoked_at = now() WHERE admin_id = $1 AND revoked_at IS NULL`, [admin.id])
  await client.query(
    `INSERT INTO audit_logs (admin_id, actor, action, entity_type, entity_id, metadata)
     VALUES ($1, 'cli', 'admin.operator_reset', 'admin', $1, $2::jsonb)`,
    [admin.id, JSON.stringify({ disable_2fa: disable2fa })],
  )
  await client.query('COMMIT')
  console.log(`Password reset for "${admin.username}". All sessions were revoked.`)
  console.log(`New password: ${password}`)
  if (disable2fa) console.log('Two-factor authentication was disabled. The admin must enroll again at next sign-in.')
} catch (err) {
  await client.query('ROLLBACK').catch(() => {})
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
} finally {
  await client.end()
}
