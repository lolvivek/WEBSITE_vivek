import Link from 'next/link'
import { getProjects, getPublishedAnnouncements, getPublishedChangelogs } from '@/lib/queries'
import { getSettings } from '@/lib/settings'
import { DEFAULT_SETTINGS, formatDate } from '@/lib/types'
import type { Announcement, ChangelogEntry, PublicProject } from '@/lib/types'
import { ProjectCarousel } from '@/components/site/ProjectCarousel'
import { DownloadCard } from '@/components/site/DownloadCard'
import { StatusBadge } from '@/components/site/StatusBadge'

export const dynamic = 'force-dynamic'

function SectionHead({ index, label, title }: { index: string; label: string; title: string }) {
  return (
    <div className="flex items-end justify-between gap-4 mb-8 border-b border-[var(--line)] pb-4">
      <div>
        <p className="font-mono-ui text-[10px] text-[var(--accent)]">[ {label} ]</p>
        <h2 className="macro text-[clamp(2rem,4.5vw,3.6rem)] mt-2">{title}</h2>
      </div>
      <span className="font-mono-ui text-[10px] text-[var(--muted)] hidden sm:block" aria-hidden>
        {index}
      </span>
    </div>
  )
}

export default async function HomePage() {
  let projects: PublicProject[] = []
  let changelogs: ChangelogEntry[] = []
  let announcements: Announcement[] = []
  let settings = DEFAULT_SETTINGS
  let dbError = false
  try {
    ;[projects, changelogs, announcements, settings] = await Promise.all([
      getProjects(),
      getPublishedChangelogs(20),
      getPublishedAnnouncements(),
      getSettings(),
    ])
  } catch (err) {
    dbError = true
    console.error('[home] data load failed:', err instanceof Error ? err.message : err)
  }

  const featured = projects.filter((p) => p.featured)
  const carouselItems = featured.length > 0 ? featured : projects
  const downloads = projects.flatMap((p) => p.downloads)
  const inDevelopment = projects.filter((p) => p.status === 'in_progress' || p.status === 'beta').length
  const released = projects.filter((p) => p.status === 'released').length

  return (
    <>
      {announcements.length > 0 ? (
        <div className="border-b border-[var(--line-strong)] bg-[var(--panel)]">
          <div className="shell py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-mono-ui text-[10px] text-[var(--accent)]">[ NOTICE ]</span>
            {announcements.map((a) => (
              <p key={a.id} className="text-sm">
                <span className="font-semibold">{a.title}</span>
                {a.body ? <span className="text-[var(--muted)]"> — {a.body}</span> : null}
              </p>
            ))}
          </div>
        </div>
      ) : null}

      {/* 1. HERO */}
      <section className="border-b-2 border-[var(--fg)] relative overflow-hidden" id="top">
        <div className="shell pt-12 pb-12 md:pt-20 md:pb-16 grid lg:grid-cols-[1.55fr_1fr] gap-10 items-end">
          <div className="reveal">
            <p className="font-mono-ui text-[11px] text-[var(--muted)] flex items-center gap-2">
              <span className="status-dot status-released pulse" aria-hidden />
              {settings.hero_kicker}
            </p>
            <h1 className="macro mt-5 text-[clamp(2.7rem,8vw,7.4rem)] break-words">{settings.hero_title}</h1>
            <div className="mt-7 flex items-center gap-3" aria-hidden>
              <span className="block h-3 w-20 bg-[var(--accent)]" />
              <span className="marquee-line flex-1 max-w-[220px]" />
            </div>
            <p className="mt-6 text-[var(--muted)] max-w-[54ch] text-[1.02rem] leading-relaxed">{settings.hero_subtitle}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="#projects" className="btn btn-accent">View projects →</Link>
              <Link href="/downloads" className="btn">Downloads</Link>
            </div>
          </div>

          <aside className="border border-[var(--line-strong)] bg-[var(--panel)]" aria-label="Archive telemetry">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--line)]">
              <span className="font-mono-ui text-[10px] text-[var(--muted)]">[ TELEMETRY ]</span>
              <span className="font-mono-ui text-[10px] text-[var(--muted)]">LIVE INDEX</span>
            </div>
            <dl className="grid grid-cols-2 gap-px bg-[var(--line)]">
              {[
                ['PROJECTS', String(projects.length).padStart(2, '0')],
                ['IN DEV / BETA', String(inDevelopment).padStart(2, '0')],
                ['RELEASED', String(released).padStart(2, '0')],
                ['PUBLIC DOWNLOADS', String(downloads.length).padStart(2, '0')],
              ].map(([label, value]) => (
                <div key={label} className="bg-[var(--panel)] px-4 py-3.5">
                  <dt className="font-mono-ui text-[9px] text-[var(--muted)]">{label}</dt>
                  <dd className="macro text-[2rem] leading-none mt-1.5">{value}</dd>
                </div>
              ))}
            </dl>
            <ul className="border-t border-[var(--line)] divide-y divide-[var(--line)]">
              {projects.slice(0, 4).map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <Link href={`/projects/${p.slug}`} className="font-mono-ui text-[11px] hover:text-[var(--accent)] transition-colors truncate">
                    {p.name}
                  </Link>
                  <StatusBadge status={p.status} />
                </li>
              ))}
              {projects.length === 0 ? (
                <li className="px-4 py-3 font-mono-ui text-[10px] text-[var(--muted)]">NO PROJECTS PUBLISHED</li>
              ) : null}
            </ul>
          </aside>
        </div>
      </section>

      {dbError ? (
        <div className="shell py-6">
          <p className="border border-[var(--accent)] px-4 py-3 font-mono-ui text-[11px] text-[var(--accent)]">
            [ DATA UNAVAILABLE ] The project database could not be reached. Try again shortly.
          </p>
        </div>
      ) : null}

      {/* 2. FEATURED PROJECTS */}
      <section id="featured" className="border-b border-[var(--line)] pt-14 pb-12">
        <div className="shell">
          <SectionHead index="SEC / 01" label="FEATURED PROJECTS" title="Selected work" />
        </div>
        {carouselItems.length > 0 ? (
          <div className="reveal">
            <ProjectCarousel projects={carouselItems} />
          </div>
        ) : (
          <div className="shell">
            <p className="font-mono-ui text-[11px] text-[var(--muted)]">NO PROJECTS YET.</p>
          </div>
        )}
        <div className="shell mt-6 flex justify-end">
          <Link href="#projects" className="font-mono-ui text-[10px] text-[var(--muted)] hover:text-[var(--fg)] underline underline-offset-4">
            [ SEE ALL PROJECTS ↓ ]
          </Link>
        </div>
      </section>

      {/* 3. ALL PROJECTS */}
      <section id="projects" className="border-b border-[var(--line)] py-14">
        <div className="shell">
          <SectionHead index="SEC / 02" label="ALL PROJECTS" title="Project index" />
          {projects.length === 0 ? (
            <p className="font-mono-ui text-[11px] text-[var(--muted)]">NO PROJECTS PUBLISHED.</p>
          ) : (
            <ol className="border-t border-[var(--line)]">
              {projects.map((p, i) => (
                <li key={p.id} className="border-b border-[var(--line)]">
                  <Link
                    href={`/projects/${p.slug}`}
                    className="group grid gap-3 md:grid-cols-[56px_1.1fr_1.4fr_auto] md:items-center py-5 px-2 -mx-2 hover:bg-[var(--panel)] transition-colors"
                  >
                    <span className="font-mono-ui text-[11px] text-[var(--muted)]">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span className="macro text-[clamp(1.3rem,2.4vw,1.9rem)] group-hover:text-[var(--accent)] transition-colors">
                      {p.name}
                    </span>
                    <span className="text-sm text-[var(--muted)] max-w-[60ch]">{p.short_description}</span>
                    <span className="flex items-center gap-4 md:justify-end">
                      <StatusBadge status={p.status} />
                      <span className="font-mono-ui text-[11px] text-[var(--fg)] group-hover:translate-x-1 transition-transform" aria-hidden>
                        →
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      {/* 4. DOWNLOADS */}
      <section id="downloads" className="border-b border-[var(--line)] py-14">
        <div className="shell">
          <SectionHead index="SEC / 03" label="DOWNLOADS" title="Published builds" />
          {downloads.length === 0 ? (
            <div className="border border-[var(--line-strong)] bg-[var(--panel)] p-6 md:p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <p className="font-mono-ui text-[11px] text-[var(--accent)]">[ NO PUBLIC DOWNLOADS ]</p>
                <p className="text-[var(--muted)] text-sm mt-2 max-w-[60ch]">
                  No builds have been published yet. Published versions appear here with file size, release date, changelog and installation steps.
                </p>
              </div>
              <Link href="/downloads" className="btn btn-ghost self-start md:self-auto">Downloads page</Link>
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              {downloads.map((d) => (
                <DownloadCard key={d.id} download={d} showProject />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 5. CHANGELOG */}
      <section id="changelog" className="border-b border-[var(--line)] py-14">
        <div className="shell">
          <SectionHead index="SEC / 04" label="CHANGELOG" title="Release notes" />
          {changelogs.length === 0 ? (
            <p className="font-mono-ui text-[11px] text-[var(--muted)]">NO CHANGELOG ENTRIES PUBLISHED.</p>
          ) : (
            <ol className="border-l-2 border-[var(--line-strong)] ml-1">
              {changelogs.map((c) => (
                <li key={c.id} className="relative pl-6 pb-8 last:pb-0">
                  <span className="absolute -left-[7px] top-1.5 w-3 h-3 bg-[var(--accent)]" aria-hidden />
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-ui text-[10px] text-[var(--muted)]">
                    <time dateTime={c.released_at}>{formatDate(c.released_at)}</time>
                    {c.version ? <span className="text-[var(--fg)]">V{c.version}</span> : null}
                    {c.project_slug ? (
                      <Link href={`/projects/${c.project_slug}`} className="text-[var(--accent)] hover:underline underline-offset-2">
                        {c.project_name}
                      </Link>
                    ) : (
                      <span>HUB</span>
                    )}
                  </div>
                  <h3 className="text-lg font-bold mt-1.5 tracking-tight">{c.title}</h3>
                  {c.body ? <p className="prose-plain text-sm mt-1.5">{c.body}</p> : null}
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      {/* 6. ABOUT + 7. CONTACT */}
      <section id="about" className="border-b border-[var(--line)] py-14">
        <div className="shell grid lg:grid-cols-[1fr_1.5fr] gap-10">
          <div>
            <p className="font-mono-ui text-[10px] text-[var(--accent)]">[ ABOUT ]</p>
            <h2 className="macro text-[clamp(2rem,4.5vw,3.6rem)] mt-2">{settings.about_title}</h2>
          </div>
          <div>
            <p className="prose-plain text-[1.02rem] !text-[var(--fg)]">{settings.about_body}</p>
            <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 gap-px bg-[var(--line)] border border-[var(--line)]">
              {[
                ['NAME', settings.owner_name],
                ['FOCUS', 'AI / CLOUD / GAME MODS'],
                ['STATUS', 'OPEN TO CONTACT'],
              ].map(([k, v]) => (
                <div key={k} className="bg-[var(--bg)] p-3">
                  <div className="font-mono-ui text-[9px] text-[var(--muted)]">{k}</div>
                  <div className="font-mono-ui text-[11px] mt-1">{v}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="contact" className="py-14">
        <div className="shell grid lg:grid-cols-[1fr_1.5fr] gap-10">
          <div>
            <p className="font-mono-ui text-[10px] text-[var(--accent)]">[ CONTACT ]</p>
            <h2 className="macro text-[clamp(2rem,4.5vw,3.6rem)] mt-2">{settings.contact_title}</h2>
          </div>
          <div>
            <p className="prose-plain text-[1.02rem] !text-[var(--fg)]">{settings.contact_body}</p>
            {settings.contact_email ? (
              <a
                href={`mailto:${settings.contact_email}`}
                className="inline-block mt-6 macro text-[clamp(1.3rem,3vw,2.3rem)] break-all hover:text-[var(--accent)] transition-colors underline decoration-2 underline-offset-8"
              >
                {settings.contact_email}
              </a>
            ) : (
              <p className="mt-6 font-mono-ui text-[11px] text-[var(--muted)]">[ NO CONTACT EMAIL SET ]</p>
            )}
          </div>
        </div>
      </section>
    </>
  )
}
