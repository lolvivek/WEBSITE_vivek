import { query } from './db'

export async function writeAudit(entry: {
  adminId?: string | null
  actor?: string | null
  action: string
  entityType?: string | null
  entityId?: string | null
  metadata?: Record<string, unknown>
  ip?: string | null
}) {
  try {
    await query(
      `INSERT INTO audit_logs (admin_id, actor, action, entity_type, entity_id, metadata, ip)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
      [
        entry.adminId ?? null,
        entry.actor ?? null,
        entry.action,
        entry.entityType ?? null,
        entry.entityId ?? null,
        JSON.stringify(entry.metadata ?? {}),
        entry.ip ?? null,
      ],
    )
  } catch (err) {
    console.error('[audit] failed to write entry:', err instanceof Error ? err.message : err)
  }
}
