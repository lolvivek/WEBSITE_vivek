import Link from 'next/link'
import type { Metadata } from 'next'
import { getPublishedChangelogs } from '@/lib/queries'
import { formatDate, type ChangelogEntry } from '@/lib/types'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Changelog, HYDRA',
  description: 'Release history for HYDRA projects, newest first.',
}

export default async function ChangelogPage() {
  let changelogs: ChangelogEntry[] = []
  let error = false
  try {
    changelogs = await getPublishedChangelogs(100)
  } catch (err) {
    error = true
    console.error('[changelog] load failed:', err instanceof Error ? err.message : err)
  }

  return (
    <div className="shell py-7">
      <section className="panel reveal">
        <p className="eyebrow">Release history</p>
        <h1 className="heading text-[clamp(1.9rem,4.5vw,2.8rem)]">Changelog</h1>
        <p className="text-[var(--muted)] mt-3 mb-7 max-w-[65ch]">
          Every HYDRA release, newest first. Projects without a release do not
          appear here until they ship one.
        </p>
        {error ? (
          <p role="alert"><strong>Data unavailable.</strong>{' '}
            <span className="text-[var(--muted)]">The changelog could not be loaded. Try again shortly.</span>
          </p>
        ) : changelogs.length === 0 ? (
          <p className="text-[var(--muted)]">No changelog entries published yet.</p>
        ) : (
          <ol className="divide-y divide-[var(--line)]">
            {changelogs.map((c) => (
              <li key={c.id} className="py-5">
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <time dateTime={c.released_at} className="font-mono text-sm text-[var(--muted)]">
                    {formatDate(c.released_at)}
                  </time>
                  {c.project_slug ? (
                    <Link href={`/projects/${c.project_slug}`} className="font-bold hover:text-[var(--accent)]">
                      {c.project_name}
                    </Link>
                  ) : (
                    <span className="font-bold">HYDRA</span>
                  )}
                  {c.version ? (
                    <span className="font-mono text-sm font-semibold text-[var(--accent)]">v{c.version}</span>
                  ) : null}
                </div>
                <h2 className="heading text-lg mt-2">{c.title}</h2>
                {c.body ? <p className="prose-plain text-sm mt-1.5">{c.body}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}
