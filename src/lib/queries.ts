import { query } from './db'
import type {
  Announcement,
  ChangelogEntry,
  PublicDownload,
  PublicProject,
  PublicVersion,
  ProjectStatus,
  Screenshot,
} from './types'

type ProjectRow = {
  id: string
  slug: string
  name: string
  short_description: string
  description: string
  status: ProjectStatus
  tech_stack: string[]
  features: string[]
  cover_url: string | null
  featured: boolean
  version_info: string
  install_instructions: string
  sort_order: number
}

type VersionRow = {
  id: string
  download_id: string
  version: string
  file_name: string
  file_size_bytes: string
  sha256: string
  release_date: string
  changelog: string
  install_instructions: string
  is_latest: boolean
}

type DownloadRow = {
  id: string
  project_id: string
  project_name: string
  project_slug: string
  title: string
  description: string
  platform: string
  is_published: boolean
}

function mapVersion(v: VersionRow): PublicVersion {
  return { ...v, file_size_bytes: Number(v.file_size_bytes) }
}

export async function getProjects(): Promise<PublicProject[]> {
  const projects = await query<ProjectRow>(
    `SELECT id, slug, name, short_description, description, status, tech_stack, features,
            cover_url, featured, version_info, install_instructions, sort_order
       FROM projects ORDER BY sort_order ASC, created_at ASC`,
  )
  const shots = await query<Screenshot>(
    `SELECT id, project_id, image_url, caption, sort_order
       FROM project_screenshots ORDER BY sort_order ASC, created_at ASC`,
  )
  const downloads = await getPublishedDownloads()
  return projects.map((p) => ({
    ...p,
    screenshots: shots.filter((s) => s.project_id === p.id),
    downloads: downloads.filter((d) => d.project_id === p.id),
  }))
}

export async function getProjectBySlug(slug: string): Promise<PublicProject | null> {
  const all = await getProjects()
  return all.find((p) => p.slug === slug) ?? null
}

// Only published download items with published versions are returned.
export async function getPublishedDownloads(): Promise<PublicDownload[]> {
  const downloads = await query<DownloadRow>(
    `SELECT d.id, d.project_id, p.name AS project_name, p.slug AS project_slug,
            d.title, d.description, d.platform, d.is_published
       FROM downloads d JOIN projects p ON p.id = d.project_id
      WHERE d.is_published = true
      ORDER BY p.sort_order ASC, d.sort_order ASC, d.created_at ASC`,
  )
  if (downloads.length === 0) return []
  const versions = await query<VersionRow>(
    `SELECT v.id, v.download_id, v.version, v.file_name, v.file_size_bytes, v.sha256,
            v.release_date::text AS release_date, v.changelog, v.install_instructions, v.is_latest
       FROM download_versions v
      WHERE v.is_published = true
        AND v.download_id = ANY($1::uuid[])
      ORDER BY v.release_date DESC, v.created_at DESC`,
    [downloads.map((d) => d.id)],
  )
  return downloads
    .map((d) => {
      const list = versions.filter((v) => v.download_id === d.id).map(mapVersion)
      // Put the explicitly marked latest version first, then the newest by date.
      list.sort((a, b) => Number(b.is_latest) - Number(a.is_latest) || b.release_date.localeCompare(a.release_date))
      return { ...d, versions: list }
    })
    .filter((d) => d.versions.length > 0)
}

export async function getProjectChangelogs(projectId: string): Promise<ChangelogEntry[]> {
  return query<ChangelogEntry>(
    `SELECT c.id, c.project_id, p.name AS project_name, p.slug AS project_slug, c.version, c.title, c.body,
            c.released_at::text AS released_at, c.is_published
       FROM changelogs c LEFT JOIN projects p ON p.id = c.project_id
      WHERE c.is_published = true AND c.project_id = $1
      ORDER BY c.released_at DESC, c.created_at DESC`,
    [projectId],
  )
}

export async function getPublishedChangelogs(limit = 30): Promise<ChangelogEntry[]> {
  return query<ChangelogEntry>(
    `SELECT c.id, c.project_id, p.name AS project_name, p.slug AS project_slug, c.version, c.title, c.body,
            c.released_at::text AS released_at, c.is_published
       FROM changelogs c LEFT JOIN projects p ON p.id = c.project_id
      WHERE c.is_published = true
      ORDER BY c.released_at DESC, c.created_at DESC
      LIMIT $1`,
    [limit],
  )
}

export async function getPublishedAnnouncements(): Promise<Announcement[]> {
  return query<Announcement>(
    `SELECT id, title, body, is_published, created_at::text AS created_at, updated_at::text AS updated_at
       FROM announcements WHERE is_published = true ORDER BY created_at DESC LIMIT 5`,
  )
}
