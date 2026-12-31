import Link from 'next/link'
import type { Metadata } from 'next'
import { getPublishedDownloads } from '@/lib/queries'
import type { PublicDownload } from '@/lib/types'
import { DownloadCard } from '@/components/site/DownloadCard'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Downloads, HYDRA',
  description: 'Published HYDRA downloads with version information, file sizes, checksums and install steps.',
}

export default async function DownloadsPage() {
  let downloads: PublicDownload[] = []
  let error = false
  try {
    downloads = await getPublishedDownloads()
  } catch (err) {
    error = true
    console.error('[downloads] load failed:', err instanceof Error ? err.message : err)
  }

  return (
    <div className="shell py-7 grid gap-6">
      <section className="panel reveal">
        <p className="eyebrow">Downloads</p>
        <h1 className="heading text-[clamp(1.9rem,4.5vw,2.8rem)]">Published builds</h1>
        <p className="text-[var(--muted)] mt-3 max-w-[65ch]">
          Every file listed here is a published release. Each entry shows its
          version, file size, release date, SHA-256 checksum, changelog and
          installation steps. Older versions stay available below the latest one.
        </p>
      </section>

      {error ? (
        <p className="panel !py-4" role="alert">
          <strong>Data unavailable.</strong>{' '}
          <span className="text-[var(--muted)]">Downloads could not be loaded. Try again shortly.</span>
        </p>
      ) : downloads.length === 0 ? (
        <section className="panel">
          <h2 className="heading text-xl">No public downloads yet</h2>
          <p className="text-[var(--muted)] mt-2 max-w-[64ch]">
            No builds have been published yet. Published ZIP files appear here
            with version information, file sizes and install steps.
          </p>
          <Link href="/projects" className="btn mt-5">Browse projects</Link>
        </section>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {downloads.map((d) => (
            <DownloadCard key={d.id} download={d} showProject />
          ))}
        </div>
      )}

      <section className="panel">
        <p className="eyebrow">Verifying files</p>
        <p className="text-sm text-[var(--muted)] max-w-[70ch]">
          Each ZIP is validated on upload and its SHA-256 checksum is stored
          with the version. Compare the checksum of your downloaded file before
          you install it. Files are never executed on the server and are never
          extracted automatically.
        </p>
      </section>
    </div>
  )
}
