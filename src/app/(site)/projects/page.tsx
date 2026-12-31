import type { Metadata } from 'next'
import { getProjects } from '@/lib/queries'
import type { PublicProject } from '@/lib/types'
import { Catalogue } from '@/components/site/Catalogue'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Projects, HYDRA',
  description: 'All HYDRA projects: PRITHVI, OmniVault, E-book Generator and Minecraft mods and modpacks.',
}

export default async function ProjectsPage() {
  let projects: PublicProject[] = []
  let error = false
  try {
    projects = await getProjects()
  } catch (err) {
    error = true
    console.error('[projects] load failed:', err instanceof Error ? err.message : err)
  }

  return (
    <div className="shell py-7">
      <section className="panel reveal">
        <p className="eyebrow">Catalogue</p>
        <h1 className="heading text-[clamp(1.9rem,4.5vw,2.8rem)]">Projects</h1>
        <p className="text-[var(--muted)] mt-3 mb-7 max-w-[65ch]">
          Every HYDRA project in one list. Released projects have a download.
          Projects in development are labelled and have no fake download button.
        </p>
        {error ? (
          <p role="alert"><strong>Data unavailable.</strong>{' '}
            <span className="text-[var(--muted)]">Projects could not be loaded. Try again shortly.</span>
          </p>
        ) : projects.length === 0 ? (
          <p className="text-[var(--muted)]">No projects published yet.</p>
        ) : (
          <Catalogue projects={projects} idSuffix="projects" />
        )}
      </section>
    </div>
  )
}
