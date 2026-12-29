import { query, queryOne } from './db'

export const USER_FAIL_LIMIT = 5
export const IP_FAIL_LIMIT = 20
export const WINDOW_MINUTES = 15

export async function checkLoginLock(username: string, ip: string): Promise<{ locked: boolean; retryAfterSeconds: number }> {
  const row = await queryOne<{
    user_fails: string
    ip_fails: string
    first_fail: string | null
  }>(
    `SELECT
       (SELECT count(*) FROM login_attempts
          WHERE lower(username) = lower($1) AND success = false
            AND created_at > now() - ($3 || ' minutes')::interval) AS user_fails,
       (SELECT count(*) FROM login_attempts
          WHERE ip = $2 AND success = false
            AND created_at > now() - ($3 || ' minutes')::interval) AS ip_fails,
       (SELECT min(created_at) FROM login_attempts
          WHERE (lower(username) = lower($1) OR ip = $2) AND success = false
            AND created_at > now() - ($3 || ' minutes')::interval) AS first_fail`,
    [username, ip, String(WINDOW_MINUTES)],
  )
  const userFails = Number(row?.user_fails || 0)
  const ipFails = Number(row?.ip_fails || 0)
  if (userFails < USER_FAIL_LIMIT && ipFails < IP_FAIL_LIMIT) {
    return { locked: false, retryAfterSeconds: 0 }
  }
  const first = row?.first_fail ? new Date(row.first_fail).getTime() : Date.now()
  const elapsed = (Date.now() - first) / 1000
  return { locked: true, retryAfterSeconds: Math.max(1, Math.ceil(WINDOW_MINUTES * 60 - elapsed)) }
}

export async function recordLoginAttempt(username: string, ip: string, success: boolean, reason: string) {
  await query(
    `INSERT INTO login_attempts (username, ip, success, reason) VALUES ($1, $2, $3, $4)`,
    [username.slice(0, 128), ip.slice(0, 64), success, reason.slice(0, 64)],
  )
}

// Small in-memory limiter for unauthenticated setup attempts.
const setupAttempts = new Map<string, { count: number; resetAt: number }>()
const SETUP_LIMIT = 10
const SETUP_WINDOW_MS = 15 * 60 * 1000

export function checkSetupLimit(ip: string): boolean {
  const now = Date.now()
  const entry = setupAttempts.get(ip)
  if (!entry || entry.resetAt < now) return true
  return entry.count < SETUP_LIMIT
}

export function recordSetupFailure(ip: string) {
  const now = Date.now()
  const entry = setupAttempts.get(ip)
  if (!entry || entry.resetAt < now) {
    setupAttempts.set(ip, { count: 1, resetAt: now + SETUP_WINDOW_MS })
  } else {
    entry.count += 1
  }
}

export function clearSetupFailures(ip: string) {
  setupAttempts.delete(ip)
}
