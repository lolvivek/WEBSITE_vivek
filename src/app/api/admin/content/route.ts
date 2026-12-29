import { json, route } from '@/lib/api'
import { requireAuth } from '@/lib/auth'
import { query } from '@/lib/db'
import type { Announcement, ChangelogEntry } from '@/lib/types'
import { getSettings } from '@/lib/settings'

export const dynamic = 'force-dynamic'

export const GET = route(async () => {
  await requireAuth()
  const [settings, announcements, changelogs, projects] = await Promise.all([
    getSettings(),
    query<Announcement>(
      `SELECT id, title, body, is_published, created_at::text AS created_at, updated_at::text AS updated_at
         FROM announcements ORDER BY created_at DESC`,
    ),
    query<ChangelogEntry>(
      `SELECT c.id, c.project_id, p.name AS project_name, p.slug AS project_slug, c.version, c.title, c.body,
              c.released_at::text AS released_at, c.is_published
         FROM changelogs c LEFT JOIN projects p ON p.id = c.project_id
        ORDER BY c.released_at DESC, c.created_at DESC`,
    ),
    query<{ id: string; name: string; slug: string }>(`SELECT id, name, slug FROM projects ORDER BY sort_order, name`),
  ])
  return json({ settings, announcements, changelogs, projects })
})
