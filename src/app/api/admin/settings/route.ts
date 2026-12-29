import { ApiError, clientIp, json, readJson, route } from '@/lib/api'
import { assertCsrf, requireAuth } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { getSettings, saveSettings } from '@/lib/settings'
import { firstIssue, settingsSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

export const PUT = route(async (req) => {
  const auth = await requireAuth('content.write')
  assertCsrf(req, auth)
  const parsed = settingsSchema.safeParse(await readJson(req))
  if (!parsed.success) throw new ApiError(400, firstIssue(parsed.error))
  await saveSettings(parsed.data)
  await writeAudit({
    adminId: auth.admin.id,
    actor: auth.admin.username,
    action: 'settings.update',
    entityType: 'settings',
    entityId: 'site',
    metadata: { keys: Object.keys(parsed.data) },
    ip: clientIp(req),
  })
  return json({ settings: await getSettings() })
})
