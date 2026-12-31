import Link from 'next/link'
import type { Metadata } from 'next'
import { getProjects } from '@/lib/queries'
import { getSettings } from '@/lib/settings'
import { DEFAULT_SETTINGS, type PublicProject } from '@/lib/types'
import { StatusBadge } from '@/components/site/StatusBadge'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'About, HYDRA',
  description: 'What HYDRA is, who builds it, and how project status works.',
}

export default async function AboutPage() {
  let settings = DEFAULT_SETTINGS
  let projects: PublicProject[] = []
  try {
    ;[settings, projects] = await Promise.all([getSettings(), getProjects()])
  } catch (err) {
    console.error('[about] load failed:', err instanceof Error ? err.message : err)
  }
  const contactEmail =
    settings.contact_email && !settings.contact_email.endsWith('@example.com')
      ? settings.contact_email
      : ''

  return (
    <div className="shell py-7 grid gap-6">
      <section className="panel reveal">
        <p className="eyebrow">About</p>
        <h1 className="heading text-[clamp(1.9rem,4.5vw,2.8rem)]">{settings.about_title}</h1>
        <p className="prose-plain text-[1.05rem] mt-4">{settings.about_body}</p>

        <h2 className="heading text-xl mt-9 mb-3">The projects</h2>
        {projects.length === 0 ? (
          <p className="text-[var(--muted)]">No projects published yet.</p>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {projects.map((p) => (
              <li key={p.id} className="py-3.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                <Link href={`/projects/${p.slug}`} className="font-bold hover:text-[var(--accent)]">
                  {p.name}
                </Link>
                <StatusBadge status={p.status} />
                <span className="text-sm text-[var(--muted)]">{p.short_description}</span>
              </li>
            ))}
          </ul>
        )}

        <h2 className="heading text-xl mt-9 mb-3">How status works here</h2>
        <p className="prose-plain">
          Released means you can download it today. In development means it is
          being built and there is no download yet. HYDRA does not show invented
          download counts, ratings or release dates.
        </p>
      </section>

      <section className="panel reveal" id="contact">
        <p className="eyebrow">Support</p>
        <h2 className="heading text-[clamp(1.6rem,3.5vw,2.2rem)]">{settings.contact_title}</h2>
        <p className="prose-plain mt-3">{settings.contact_body}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href="https://github.com/lolvivek" rel="noopener" className="btn btn-accent">
            GitHub profile
          </a>
          {contactEmail ? (
            <a href={`mailto:${contactEmail}`} className="btn">Email {contactEmail}</a>
          ) : null}
          <Link href="/projects" className="btn btn-ghost">Browse projects</Link>
        </div>
      </section>
    </div>
  )
}
