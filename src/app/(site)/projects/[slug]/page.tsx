import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getProjectBySlug, getProjectChangelogs } from '@/lib/queries'
import { formatDate, type PublicProject } from '@/lib/types'
import { CoverImage } from '@/components/site/CoverImage'
import { StatusBadge } from '@/components/site/StatusBadge'
import { DownloadCard } from '@/components/site/DownloadCard'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  try {
    const project = await getProjectBySlug(slug)
    if (project) return { title: `${project.name} — Project Hub`, description: project.short_description }
  } catch {
    /* fall through */
  }
  return { title: 'Project — Project Hub' }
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

  return (
    <>
      <section className="border-b-2 border-[var(--fg)]">
        <div className="shell pt-8 pb-10">
          <nav aria-label="Breadcrumb" className="font-mono-ui text-[10px] text-[var(--muted)]">
            <Link href="/" className="hover:text-[var(--fg)]">HOME</Link>
            <span className="mx-2">/</span>
            <Link href="/#projects" className="hover:text-[var(--fg)]">PROJECTS</Link>
            <span className="mx-2">/</span>
            <span className="text-[var(--fg)]">{project.name}</span>
          </nav>

          <div className="mt-8 grid lg:grid-cols-[1.4fr_1fr] gap-10 items-end">
            <div>
              <StatusBadge status={project.status} />
              <h1 className="macro text-[clamp(2.4rem,7vw,5.8rem)] mt-4 break-words">{project.name}</h1>
              <p className="mt-5 text-[var(--muted)] max-w-[56ch] text-[1.05rem] leading-relaxed">{project.short_description}</p>
              <div className="mt-7 flex flex-wrap gap-3">
                {latestDownload ? (
                  <a href={`/api/download/${latestDownload.id}`} className="btn btn-accent">
                    ↓ Download latest ({latestDownload.version})
                  </a>
                ) : (
                  <span className="btn btn-ghost btn-disabled" aria-disabled="true">No public download yet</span>
                )}
                <Link href="#downloads" className="btn">Downloads & install</Link>
              </div>
            </div>
            <div className="border aspect-[16/10] bg-[var(--panel-2)] overflow-hidden">
              <CoverImage src={project.cover_url} alt={`${project.name} cover`} priority />
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-[var(--line)]">
        <div className="shell py-10 grid lg:grid-cols-[1fr_1.6fr] gap-10">
          <div>
            <p className="font-mono-ui text-[10px] text-[var(--accent)]">[ PROJECT DATA ]</p>
            <dl className="mt-5 border border-[var(--line)] divide-y divide-[var(--line)]">
              <div className="p-3">
                <dt className="font-mono-ui text-[9px] text-[var(--muted)]">STATUS</dt>
                <dd className="mt-1"><StatusBadge status={project.status} /></dd>
              </div>
              <div className="p-3">
                <dt className="font-mono-ui text-[9px] text-[var(--muted)]">VERSION INFO</dt>
                <dd className="text-sm mt-1">{project.version_info || 'Not specified'}</dd>
              </div>
              <div className="p-3">
                <dt className="font-mono-ui text-[9px] text-[var(--muted)]">TECHNOLOGY</dt>
                <dd className="mt-2 flex flex-wrap gap-1.5">
                  {project.tech_stack.length > 0 ? project.tech_stack.map((t) => (
                    <span key={t} className="font-mono-ui text-[10px] px-2 py-0.5 border border-[var(--line-strong)] text-[var(--muted)]">{t}</span>
                  )) : <span className="text-sm text-[var(--muted)]">Not specified</span>}
                </dd>
              </div>
              <div className="p-3">
                <dt className="font-mono-ui text-[9px] text-[var(--muted)]">PUBLIC DOWNLOADS</dt>
                <dd className="text-sm mt-1">{project.downloads.length > 0 ? `${project.downloads.length} available` : 'None published yet'}</dd>
              </div>
            </dl>
          </div>

          <div className="space-y-10">
            <div>
              <p className="font-mono-ui text-[10px] text-[var(--accent)]">[ DESCRIPTION ]</p>
              <h2 className="macro text-[clamp(1.6rem,3vw,2.4rem)] mt-2 mb-4">About this project</h2>
              <p className="prose-plain text-[1.02rem] !text-[var(--fg)]">
                {project.description || project.short_description}
              </p>
            </div>

            {project.features.length > 0 ? (
              <div>
                <p className="font-mono-ui text-[10px] text-[var(--accent)]">[ FEATURES ]</p>
                <h2 className="macro text-[clamp(1.6rem,3vw,2.4rem)] mt-2 mb-4">Feature scope</h2>
                <ul className="grid sm:grid-cols-2 gap-px bg-[var(--line)] border border-[var(--line)]">
                  {project.features.map((f, i) => (
                    <li key={i} className="bg-[var(--bg)] p-3.5 text-sm flex gap-3">
                      <span className="font-mono-ui text-[10px] text-[var(--accent)] mt-1 shrink-0">{String(i + 1).padStart(2, '0')}</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <p className="font-mono-ui text-[10px] text-[var(--muted)] mt-3">
                  {project.status === 'released'
                    ? 'STATUS: RELEASED — FEATURES LISTED ARE SHIPPED.'
                    : 'FEATURES LIST THE INTENDED SCOPE. THIS PROJECT IS NOT RELEASED YET.'}
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* SCREENSHOTS */}
      <section className="border-b border-[var(--line)]" id="screenshots">
        <div className="shell py-10">
          <p className="font-mono-ui text-[10px] text-[var(--accent)]">[ SCREENSHOTS ]</p>
          <h2 className="macro text-[clamp(1.6rem,3vw,2.4rem)] mt-2 mb-6">Screens</h2>
          {project.screenshots.length === 0 ? (
            <p className="font-mono-ui text-[11px] text-[var(--muted)]">NO SCREENSHOTS PUBLISHED YET.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {project.screenshots.map((s) => (
                <figure key={s.id} className="border border-[var(--line-strong)] bg-[var(--panel)]">
                  <div className="aspect-[16/10] overflow-hidden bg-[var(--panel-2)]">
                    <CoverImage src={s.image_url} alt={s.caption || `${project.name} screenshot`} />
                  </div>
                  {s.caption ? (
                    <figcaption className="px-3 py-2 font-mono-ui text-[10px] text-[var(--muted)]">{s.caption}</figcaption>
                  ) : null}
                </figure>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* DOWNLOADS + INSTALL */}
      <section className="border-b border-[var(--line)]" id="downloads">
        <div className="shell py-10">
          <p className="font-mono-ui text-[10px] text-[var(--accent)]">[ DOWNLOADS ]</p>
          <h2 className="macro text-[clamp(1.6rem,3vw,2.4rem)] mt-2 mb-6">Download & install</h2>
          {project.downloads.length === 0 ? (
            <div className="border border-[var(--line-strong)] bg-[var(--panel)] p-6">
              <p className="font-mono-ui text-[11px] text-[var(--accent)]">[ NO PUBLIC DOWNLOAD ]</p>
              <p className="text-sm text-[var(--muted)] mt-2 max-w-[64ch]">
                No build has been published for this project yet. When a version is published, its file, size, release date, changelog and installation steps appear here.
              </p>
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              {project.downloads.map((d) => (
                <DownloadCard key={d.id} download={d} />
              ))}
            </div>
          )}

          <div className="mt-10">
            <p className="label">General installation instructions</p>
            <div className="border border-[var(--line)] bg-[var(--panel)] p-5">
              <p className="prose-plain text-sm">
                {project.install_instructions || 'No installation instructions are published yet.'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CHANGELOG */}
      <section className="py-10">
        <div className="shell">
          <p className="font-mono-ui text-[10px] text-[var(--accent)]">[ CHANGELOG ]</p>
          <h2 className="macro text-[clamp(1.6rem,3vw,2.4rem)] mt-2 mb-6">Project changelog</h2>
          {changelogs.length === 0 ? (
            <p className="font-mono-ui text-[11px] text-[var(--muted)]">NO CHANGELOG ENTRIES FOR THIS PROJECT.</p>
          ) : (
            <ol className="border-l-2 border-[var(--line-strong)] ml-1">
              {changelogs.map((c) => (
                <li key={c.id} className="relative pl-6 pb-7 last:pb-0">
                  <span className="absolute -left-[7px] top-1.5 w-3 h-3 bg-[var(--accent)]" aria-hidden />
                  <div className="flex flex-wrap items-center gap-x-3 font-mono-ui text-[10px] text-[var(--muted)]">
                    <time dateTime={c.released_at}>{formatDate(c.released_at)}</time>
                    {c.version ? <span className="text-[var(--fg)]">V{c.version}</span> : null}
                  </div>
                  <h3 className="text-lg font-bold mt-1.5 tracking-tight">{c.title}</h3>
                  {c.body ? <p className="prose-plain text-sm mt-1.5">{c.body}</p> : null}
                </li>
              ))}
            </ol>
          )}
          <div className="mt-10">
            <Link href="/#projects" className="btn btn-ghost">← All projects</Link>
          </div>
        </div>
      </section>
    </>
  )
}
