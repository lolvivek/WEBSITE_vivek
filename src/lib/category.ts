import type { PublicProject } from './types'

export type Category = 'apps' | 'tools' | 'ebooks' | 'minecraft'

export const CATEGORIES: { value: Category | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'apps', label: 'Apps' },
  { value: 'tools', label: 'Tools' },
  { value: 'ebooks', label: 'E-books' },
  { value: 'minecraft', label: 'Minecraft' },
]

/**
 * Category is derived, not stored: the schema has no category column, and
 * adding one for four known projects would be migration weight for a label.
 * Rules are explicit so a new project lands somewhere predictable.
 */
export function projectCategories(project: Pick<PublicProject, 'slug' | 'tech_stack'>): Category[] {
  const slug = project.slug.toLowerCase()
  const tech = project.tech_stack.join(' ').toLowerCase()
  if (slug.includes('minecraft') || slug.includes('modpack') || tech.includes('minecraft')) {
    return ['minecraft']
  }
  if (slug.includes('ebook') || slug.includes('e-book')) return ['ebooks', 'tools']
  if (slug.includes('vault')) return ['apps']
  return ['tools']
}

export function categoryLabel(project: Pick<PublicProject, 'slug' | 'tech_stack'>): string {
  const [first] = projectCategories(project)
  return CATEGORIES.find((c) => c.value === first)?.label ?? 'Project'
}

/** Per-project accent. Used on the card border and category tag only. */
export function projectAccentVar(slug: string): string {
  const s = slug.toLowerCase()
  if (s.includes('prithvi')) return 'var(--prithvi)'
  if (s.includes('vault')) return 'var(--vault)'
  if (s.includes('ebook') || s.includes('e-book')) return 'var(--ebook)'
  if (s.includes('minecraft') || s.includes('modpack')) return 'var(--mc)'
  return 'var(--accent)'
}
