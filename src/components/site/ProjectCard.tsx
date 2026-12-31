import Link from 'next/link'
import type { CSSProperties } from 'react'
import { categoryLabel, projectAccentVar } from '@/lib/category'
import type { PublicProject } from '@/lib/types'
import { CoverImage } from './CoverImage'
import { StatusBadge } from './StatusBadge'

export function ProjectCard({ project }: { project: PublicProject }) {
  const latest = project.downloads[0]?.versions[0]
  const accent = projectAccentVar(project.slug)
  return (
    <article
      className="project-card"
      style={{ '--card-accent': accent } as CSSProperties}
    >
      <Link
        href={`/projects/${project.slug}`}
        className="card-cover block relative aspect-[16/8.5] overflow-hidden bg-[var(--panel-2)]"
        tabIndex={-1}
        aria-hidden
      >
        <CoverImage src={project.cover_url} alt={`${project.name} cover art`} />
      </Link>
      <div className="p-5 flex flex-col flex-1 gap-3">
        <div className="flex items-start justify-between gap-3">
          <h3 className="heading text-[1.3rem]">
            <Link href={`/projects/${project.slug}`} className="hover:text-[var(--accent)] transition-colors">
              {project.name}
            </Link>
          </h3>
          <StatusBadge status={project.status} className="mt-1 shrink-0" />
        </div>
        <p className="text-sm text-[var(--muted)] leading-relaxed">{project.short_description}</p>
        <div className="flex flex-wrap gap-1.5">
          <span className="tag" style={{ color: accent, borderColor: accent }}>
            {categoryLabel(project)}
          </span>
          {latest ? <span className="tag">v{latest.version}</span> : null}
          {project.tech_stack.slice(0, 3).map((tech) => (
            <span key={tech} className="tag">{tech}</span>
          ))}
        </div>
        <div className="mt-auto pt-3 flex flex-wrap gap-2">
          <Link href={`/projects/${project.slug}`} className="btn flex-1">
            View {project.name}
          </Link>
          {latest ? (
            <a
              href={`/api/download/${latest.id}`}
              className="btn btn-accent"
              title={`Download ${latest.file_name} (${latest.version})`}
            >
              Download v{latest.version}
            </a>
          ) : (
            <span className="btn btn-ghost btn-disabled" aria-disabled="true" title="No public download yet">
              Coming soon
            </span>
          )}
        </div>
      </div>
    </article>
  )
}
