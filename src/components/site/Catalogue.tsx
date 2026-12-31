'use client'

import { useEffect, useMemo, useState } from 'react'
import { CATEGORIES, projectCategories, type Category } from '@/lib/category'
import type { PublicProject } from '@/lib/types'
import { ProjectCard } from './ProjectCard'

export function Catalogue({
  projects,
  idSuffix = 'main',
}: {
  projects: PublicProject[]
  idSuffix?: string
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState<Category | 'all'>('all')

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('cat')
    if (param && CATEGORIES.some((c) => c.value === param)) {
      setActive(param as Category | 'all')
    }
  }, [])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return projects.filter((p) => {
      const inCategory = active === 'all' || projectCategories(p).includes(active)
      const text = `${p.name} ${p.short_description} ${p.tech_stack.join(' ')} ${p.status}`.toLowerCase()
      return inCategory && (q === '' || text.includes(q))
    })
  }, [projects, query, active])

  const searchId = `project-search-${idSuffix}`

  return (
    <div>
      <div className="flex flex-wrap items-end gap-4 mb-5">
        <div className="flex-1 min-w-[240px]">
          <label htmlFor={searchId} className="label">Search projects</label>
          <input
            id={searchId}
            type="search"
            className="input"
            placeholder="Try OmniVault, Minecraft, e-book"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
          {CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              className="chip"
              aria-pressed={active === c.value}
              onClick={() => setActive(c.value)}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>
      <p className="font-mono-ui text-[11px] text-[var(--muted)] mb-4" aria-live="polite">
        {shown.length === 1 ? '1 project shown' : `${shown.length} projects shown`}
      </p>
      {shown.length === 0 ? (
        <div className="border border-dashed border-[var(--line-strong)] rounded-md p-10 text-center">
          <p className="font-bold text-lg">No projects match that search.</p>
          <p className="text-sm text-[var(--muted)] mt-2">
            Clear the search or pick a different category to see the full list.
          </p>
          <button
            type="button"
            className="btn mt-5"
            onClick={() => { setQuery(''); setActive('all') }}
          >
            Show all projects
          </button>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((p) => (
            <ProjectCard key={p.id} project={p} />
          ))}
        </div>
      )}
    </div>
  )
}
