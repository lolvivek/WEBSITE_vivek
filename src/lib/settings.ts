import { query } from './db'
import { DEFAULT_SETTINGS, type SiteSettings } from './types'

export async function getSettings(): Promise<SiteSettings> {
  const rows = await query<{ key: string; value: unknown }>(
    `SELECT key, value FROM settings WHERE key = ANY($1::text[])`,
    [Object.keys(DEFAULT_SETTINGS)],
  )
  const merged: SiteSettings = { ...DEFAULT_SETTINGS }
  for (const row of rows) {
    if (row.key in merged && typeof row.value === 'string') {
      ;(merged as unknown as Record<string, string>)[row.key] = row.value
    }
  }
  return merged
}

export async function saveSettings(input: SiteSettings) {
  for (const [key, value] of Object.entries(input)) {
    await query(
      `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2::jsonb, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [key, JSON.stringify(value)],
    )
  }
}
