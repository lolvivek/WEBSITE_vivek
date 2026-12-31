import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import type { CSSProperties } from 'react'
import { getProjectBySlug, getProjectChangelogs } from '@/lib/queries'
import { categoryLabel, projectAccentVar } from '@/lib/category'
import { formatDate, type PublicProject } from '@/lib/types'
import { CoverImage } from '@/components/site/CoverImage'
import { StatusBadge } from '@/components/site/StatusBadge'
import { DownloadCard } from '@/components/site/DownloadCard'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  try {
    const project = await getProjectBySlug(slug)
    if (project) return { title: `${project.name}, HYDRA`, description: project.short_description }
  } catch {
    /* fall through */
  }
  return { title: 'Project, HYDRA' }
}

export default async function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  let project: PublicProject | null = null
  let changelogs: Awaited<ReturnType<typeof getProjectChangelogs>> = []
  try {
    project = await getProjectBySlug(slug)
    if (project) changelogs = await getProjectChangelogs(project.id)
  } catch (err) {
    console.error('[project] load failed:', err instanceof Error ? err.message : err)
  }
  if (!project) notFound()

  const latestDownload = project.downloads[0]?.versions[0]
  const accent = projectAccentVar(project.slug)

  return (
    <div className="shell py-7 grid gap-6">
      <nav aria-label="Breadcrumb" className="text-sm text-[var(--muted)]">
        <Link href="/" className="hover:text-[var(--accent)]">Home</Link>
        <span className="mx-2" aria-hidden>/</span>
        <Link href="/projects" className="hover:text-[var(--accent)]">Projects</Link>
        <span className="mx-2" aria-hidden>/</span>
        <span className="text-[var(--fg)] font-semibold">{project.name}</span>
      </nav>

      {/* Header panel: cover art, status, download */}
      <section
        className="panel reveal !p-0 overflow-hidden grid lg:grid-cols-[1.15fr_1fr]"
        style={{ '--card-accent': accent } as CSSProperties}
      >
        <div className="card-cover relative aspect-[16/8.5] lg:aspect-auto lg:min-h-[340px] bg-[var(--panel-2)]">
          <CoverImage src={project.cover_url} alt={`${project.name} cover art`} priority />
        </div>
        <div className="p-6 md:p-8 flex flex-col gap-4">
          <div className="flex flex-wrap gap-1.5">
            <span className="tag" style={{ color: accent, borderColor: accent }}>
              {categoryLabel(project)}
            </span>
            <StatusBadge status={project.status} />
            {latestDownload ? <span className="tag">v{latestDownload.version}</span> : null}
          </div>
          <h1 className="heading text-[clamp(2rem,4.5vw,2.9rem)] break-words">{project.name}</h1>
          <p className="text-[var(--muted)] leading-relaxed">{project.short_description}</p>
          <dl className="border-t border-[var(--line)]">
            <div className="flex justify-between gap-4 py-2.5 border-b border-[var(--line)] text-sm">
              <dt className="text-[var(--muted)]">Status</dt>
              <dd className="font-semibold"><StatusBadge status={project.status} /></dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5 border-b border-[var(--line)] text-sm">
              <dt className="text-[var(--muted)]">Version info</dt>
              <dd className="font-semibold text-right">{project.version_info || 'Not specified'}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5 border-b border-[var(--line)] text-sm">
              <dt className="text-[var(--muted)]">Public downloads</dt>
              <dd className="font-semibold">
                {project.downloads.length > 0 ? `${project.downloads.length} available` : 'None published yet'}
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-3 mt-auto">
            {latestDownload ? (
              <a href={`/api/download/${latestDownload.id}`} className="btn btn-accent">
                Download latest (v{latestDownload.version})
              </a>
            ) : (
              <span className="btn btn-ghost btn-disabled" aria-disabled="true">
                No public download yet
              </span>
            )}
            <Link href="#downloads" className="btn">Downloads and install</Link>
          </div>
        </div>
      </section>

      <div className="grid lg:grid-cols-[1.6fr_1fr] gap-6 items-start">
        <div className="grid gap-6">
          <section className="panel">
            <p className="eyebrow">About</p>
            <h2 className="heading text-[clamp(1.5rem,3vw,2rem)] mb-4">About this project</h2>
            <p className="prose-plain text-[1.02rem]">
              {project.description || project.short_description}
            </p>
            {project.features.length > 0 ? (
              <>
                <h3 className="heading text-lg mt-8 mb-3">Feature scope</h3>
                <ul className="grid sm:grid-cols-2 gap-3">
                  {project.features.map((f, i) => (
                    <li key={i} className="border border-[var(--line)] rounded bg-[var(--panel-2)] p-3.5 text-sm">
                      {f}
                    </li>
                  ))}
                </ul>
                <p className="text-sm text-[var(--muted)] mt-3">
                  {project.status === 'released'
                    ? 'This project is released. The features listed are shipped.'
                    : 'Features list the intended scope. This project is not released yet.'}
                </p>
              </>
            ) : null}
          </section>

          <section className="panel" id="screenshots">
            <p className="eyebrow">Gallery</p>
            <h2 className="heading text-[clamp(1.5rem,3vw,2rem)] mb-5">Screenshots</h2>
            {project.screenshots.length === 0 ? (
              <p className="text-[var(--muted)]">No screenshots published yet. Only real uploads are shown here.</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {project.screenshots.map((s) => (
                  <figure key={s.id} className="border border-[var(--line)] rounded-md bg-[var(--panel-2)] overflow-hidden">
                    <div className="aspect-[16/10] overflow-hidden">
                      <CoverImage src={s.image_url} alt={s.caption || `${project.name} screenshot`} />
                    </div>
                    {s.caption ? (
                      <figcaption className="px-3 py-2 text-sm text-[var(--muted)]">{s.caption}</figcaption>
                    ) : null}
                  </figure>
                ))}
              </div>
            )}
          </section>

          <section className="panel" id="changelog">
            <p className="eyebrow">Changelog</p>
            <h2 className="heading text-[clamp(1.5rem,3vw,2rem)] mb-5">Project changelog</h2>
            {changelogs.length === 0 ? (
              <p className="text-[var(--muted)]">No changelog entries for this project yet.</p>
            ) : (
              <ol className="divide-y divide-[var(--line)]">
                {changelogs.map((c) => (
                  <li key={c.id} className="py-4">
                    <div className="flex flex-wrap items-baseline gap-x-4">
                      <time dateTime={c.released_at} className="font-mono text-sm text-[var(--muted)]">
                        {formatDate(c.released_at)}
                      </time>
                      {c.version ? (
                        <span className="font-mono text-sm font-semibold text-[var(--accent)]">v{c.version}</span>
                      ) : null}
                    </div>
                    <h3 className="heading text-lg mt-1.5">{c.title}</h3>
                    {c.body ? <p className="prose-plain text-sm mt-1.5">{c.body}</p> : null}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <div className="grid gap-6">
          <section className="panel">
            <p className="eyebrow">Details</p>
            <h2 className="heading text-xl mb-4">Technology</h2>
            {project.tech_stack.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {project.tech_stack.map((t) => (
                  <span key={t} className="tag">{t}</span>
                ))}
              </div>
            ) : (
              <p className="text-[var(--muted)] text-sm">Not specified yet.</p>
            )}
            <h3 className="heading text-lg mt-7 mb-2">Installation</h3>
            <p className="prose-plain text-sm">
              {project.install_instructions || 'No installation instructions are published yet.'}
            </p>
          </section>

          <section className="panel" id="downloads">
            <p className="eyebrow">Downloads</p>
            <h2 className="heading text-xl mb-4">Download and install</h2>
            {project.downloads.length === 0 ? (
              <>
                <p className="font-semibold">No public download yet</p>
                <p className="text-sm text-[var(--muted)] mt-2">
                  No build has been published for this project. When a version
                  is published, its file, size, release date, checksum,
                  changelog and installation steps appear here.
                </p>
              </>
            ) : (
              <div className="grid gap-5">
                {project.downloads.map((d) => (
                  <DownloadCard key={d.id} download={d} />
                ))}
              </div>
            )}
          </section>

          <Link href="/projects" className="btn btn-ghost justify-self-start">← All projects</Link>
        </div>
      </div>
    </div>
  )
}
