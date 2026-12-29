export type ProjectStatus = 'concept' | 'in_progress' | 'beta' | 'released' | 'archived'

export const PROJECT_STATUSES: ProjectStatus[] = ['concept', 'in_progress', 'beta', 'released', 'archived']

export const STATUS_LABELS: Record<ProjectStatus, string> = {
  concept: 'CONCEPT',
  in_progress: 'IN DEVELOPMENT',
  beta: 'BETA',
  released: 'RELEASED',
  archived: 'ARCHIVED',
}

export interface Screenshot {
  id: string
  project_id: string
  image_url: string
  caption: string
  sort_order: number
}

export interface PublicVersion {
  id: string
  version: string
  file_name: string
  file_size_bytes: number
  sha256: string
  release_date: string
  changelog: string
  install_instructions: string
  is_latest: boolean
}

export interface PublicDownload {
  id: string
  project_id: string
  project_name: string
  project_slug: string
  title: string
  description: string
  platform: string
  is_published: boolean
  versions: PublicVersion[]
}

export interface PublicProject {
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
  screenshots: Screenshot[]
  downloads: PublicDownload[]
}

export interface AdminDownload extends PublicDownload {
  sort_order: number
  all_versions: AdminVersion[]
}

export interface AdminVersion extends PublicVersion {
  download_id: string
  storage_key: string
  is_published: boolean
  created_at: string
}

export interface AdminProject extends Omit<PublicProject, 'downloads'> {
  created_at: string
  updated_at: string
}

export interface Announcement {
  id: string
  title: string
  body: string
  is_published: boolean
  created_at: string
  updated_at: string
}

export interface ChangelogEntry {
  id: string
  project_id: string | null
  project_name: string | null
  project_slug: string | null
  version: string
  title: string
  body: string
  released_at: string
  is_published: boolean
}

export interface SiteSettings {
  site_title: string
  owner_name: string
  hero_kicker: string
  hero_title: string
  hero_subtitle: string
  about_title: string
  about_body: string
  contact_title: string
  contact_body: string
  contact_email: string
  footer_note: string
}

export const DEFAULT_SETTINGS: SiteSettings = {
  site_title: 'PROJECT HUB',
  owner_name: 'INDEPENDENT DEVELOPER',
  hero_kicker: 'PROJECT ARCHIVE / REV 1.0',
  hero_title: 'SOFTWARE BUILT BY HAND.',
  hero_subtitle:
    'A personal archive of AI tools, cloud interfaces and game systems. Each project is listed with its real status. Unfinished work is marked as unfinished.',
  about_title: 'ABOUT',
  about_body:
    'I am an independent developer. I build AI assistants, developer tools and game modifications. This hub is the single place where I publish project notes, versions and downloads.\n\nEvery project page shows the current status. Download links appear only after a build is published.',
  contact_title: 'CONTACT',
  contact_body: 'For questions, bug reports or collaboration, send an email. Replies usually take a few days.',
  contact_email: 'hello@example.com',
  footer_note: 'Built and maintained by one developer.',
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const value = bytes / Math.pow(1024, i)
  return `${value >= 10 || i === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`
}

export function formatDate(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value.length === 10 ? `${value}T00:00:00Z` : value) : value
  if (Number.isNaN(d.getTime())) return String(value)
  return d.toISOString().slice(0, 10)
}
