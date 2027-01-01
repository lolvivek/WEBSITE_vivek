import Link from 'next/link'
import { getProjects, getPublishedAnnouncements, getPublishedChangelogs } from '@/lib/queries'
import { getSettings } from '@/lib/settings'
import { projectCategories } from '@/lib/category'
import { DEFAULT_SETTINGS, formatDate } from '@/lib/types'
import type { Announcement, ChangelogEntry, PublicProject } from '@/lib/types'
import { HeroDeck } from '@/components/site/HeroDeck'
import { Catalogue } from '@/components/site/Catalogue'
import { ProjectCard } from '@/components/site/ProjectCard'

export const dynamic = 'force-dynamic'

function PanelHead({ eyebrow, title, lede }: { eyebrow: string; title: string; lede?: string }) {
  return (
    <div className="mb-6">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="heading type-h2">{title}</h2>
      {lede ? <p className="text-[var(--muted)] mt-2 max-w-[65ch]">{lede}</p> : null}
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
  const minecraft = projects.filter((p) => projectCategories(p).includes('minecraft'))
  const latestReleases = changelogs.slice(0, 3)
  const contactEmail =
    settings.contact_email && !settings.contact_email.endsWith('@example.com')
      ? settings.contact_email
      : ''

  return (
    <div className="shell py-8 grid gap-8">
      {announcements.length > 0 ? (
        <div className="panel !py-4" role="status">
          {announcements.map((a) => (
            <p key={a.id} className="text-sm">
              <span className="eyebrow !mb-0 mr-3">Notice</span>
              <span className="font-semibold">{a.title}</span>
              {a.body ? <span className="text-[var(--muted)]">: {a.body}</span> : null}
            </p>
          ))}
        </div>
      ) : null}

      {/* Hook: headline lower-left, hanging crew badges over a Three.js
          depth field. Drag a badge, click to flip it, open its page.
          Scroll turns the stage from night to dawn (GSAP ScrollTrigger). */}
      <HeroDeck
        projects={carouselItems}
        kicker={settings.hero_kicker}
        title={settings.hero_title}
        subtitle={settings.hero_subtitle}
      />

      {dbError ? (
        <p className="panel !py-4 text-sm" role="alert">
          <strong>Data unavailable.</strong>{' '}
          <span className="text-[var(--muted)]">The project database could not be reached. Try again shortly.</span>
        </p>
      ) : null}

      {/* Latest releases */}
      <section className="panel reveal" id="latest-releases" aria-labelledby="releases-h">
        <div id="releases-h">
          <PanelHead
            eyebrow="Changelog"
            title="Latest releases"
            lede="Only real releases are listed here. Nothing is padded out."
          />
        </div>
        {latestReleases.length === 0 ? (
          <p className="text-[var(--muted)]">
            No releases published yet. The first release will appear here and on the{' '}
            <Link href="/changelog" className="underline underline-offset-4 hover:text-[var(--accent)]">changelog page</Link>.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {latestReleases.map((c) => (
              <li key={c.id} className="py-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <time dateTime={c.released_at} className="font-mono text-sm text-[var(--muted)]">
                  {formatDate(c.released_at)}
                </time>
                {c.project_slug ? (
                  <Link href={`/projects/${c.project_slug}`} className="font-bold hover:text-[var(--accent)]">
                    {c.project_name}
                  </Link>
                ) : (
                  <span className="font-bold">{settings.site_title}</span>
                )}
                {c.version ? (
                  <span className="font-mono text-sm font-semibold text-[var(--accent)]">v{c.version}</span>
                ) : null}
                <span className="font-semibold">{c.title}</span>
                {c.body ? <p className="prose-plain text-sm w-full">{c.body}</p> : null}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/changelog" className="btn">Full changelog</Link>
          <Link href="/downloads" className="btn btn-ghost">All downloads</Link>
        </div>
      </section>

      {/* Catalogue */}
      <section className="panel reveal" id="projects" aria-labelledby="all-h">
        <div id="all-h">
          <PanelHead
            eyebrow="Catalogue"
            title="All projects"
            lede="Search by name or filter by category."
          />
        </div>
        {projects.length === 0 ? (
          <p className="text-[var(--muted)]">No projects published yet.</p>
        ) : (
          <Catalogue projects={projects} idSuffix="home" />
        )}
      </section>

      {/* Minecraft */}
      <section className="panel reveal" id="minecraft" aria-labelledby="mc-h">
        <div id="mc-h">
          <PanelHead
            eyebrow="Minecraft"
            title="Mods and modpacks"
            lede="Minecraft work lives here with the same honest status rules: released means downloadable, in development means not yet."
          />
        </div>
        {minecraft.length > 0 ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 mb-6">
            {minecraft.map((p) => (
              <ProjectCard key={p.id} project={p} />
            ))}
          </div>
        ) : (
          <p className="text-[var(--muted)] mb-6">No Minecraft projects published yet.</p>
        )}
        <Link href="/projects?cat=minecraft" className="btn">All Minecraft projects</Link>
      </section>

      {/* About and support */}
      <section className="panel reveal" id="about" aria-labelledby="about-h">
        <div id="about-h">
          <PanelHead eyebrow="About" title={settings.about_title} />
        </div>
        <p className="prose-plain text-[1.02rem]">{settings.about_body}</p>
        <h3 id="contact" className="heading text-lg mt-8 mb-2 scroll-mt-24">{settings.contact_title}</h3>
        <p className="prose-plain">{settings.contact_body}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/about" className="btn">More about {settings.site_title}</Link>
          <a href="https://github.com/lolvivek" rel="noopener" className="btn btn-ghost">
            GitHub profile
          </a>
          {contactEmail ? (
            <a href={`mailto:${contactEmail}`} className="btn btn-ghost">
              Email {contactEmail}
            </a>
          ) : null}
        </div>
      </section>
    </div>
  )
}
