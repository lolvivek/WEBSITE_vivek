import Link from 'next/link'
import type { Metadata } from 'next'
import { getPublishedDownloads } from '@/lib/queries'
import type { PublicDownload } from '@/lib/types'
import { DownloadCard } from '@/components/site/DownloadCard'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Downloads — Project Hub',
  description: 'Published project downloads with version information, file sizes and install steps.',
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
    <>
      <section className="border-b-2 border-[var(--fg)]">
        <div className="shell pt-12 pb-10">
          <p className="font-mono-ui text-[11px] text-[var(--muted)]">
            <Link href="/" className="hover:text-[var(--fg)]">HOME</Link>
            <span className="mx-2">/</span>
            <span className="text-[var(--fg)]">DOWNLOADS</span>
          </p>
          <h1 className="macro text-[clamp(2.6rem,8vw,6.4rem)] mt-5">Downloads</h1>
          <p className="mt-5 text-[var(--muted)] max-w-[58ch]">
            Every file listed here is a published release. Each entry shows its version, file size, release date, checksum, changelog and installation steps. Older versions stay available below the latest one.
          </p>
        </div>
      </section>

      <section className="py-12">
        <div className="shell">
          {error ? (
            <p className="border border-[var(--accent)] px-4 py-3 font-mono-ui text-[11px] text-[var(--accent)]">
              [ DATA UNAVAILABLE ] Downloads could not be loaded. Try again shortly.
            </p>
          ) : downloads.length === 0 ? (
            <div className="border border-[var(--line-strong)] bg-[var(--panel)] p-6 md:p-8">
              <p className="font-mono-ui text-[11px] text-[var(--accent)]">[ NO PUBLIC DOWNLOADS ]</p>
              <p className="text-sm text-[var(--muted)] mt-2 max-w-[64ch]">
                No builds have been published yet. Published ZIP files appear here with version information, file sizes and install steps.
              </p>
              <Link href="/#projects" className="btn btn-ghost mt-5">Browse projects</Link>
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              {downloads.map((d) => (
                <DownloadCard key={d.id} download={d} showProject />
              ))}
            </div>
          )}

          <div className="mt-12 border border-[var(--line)] p-5">
            <p className="font-mono-ui text-[10px] text-[var(--muted)]">[ VERIFYING FILES ]</p>
            <p className="text-sm text-[var(--muted)] mt-2 max-w-[70ch]">
              Each ZIP is validated on upload and its SHA-256 checksum is stored with the version. Compare the checksum of your downloaded file before you install it. Files are never executed on the server and are never extracted automatically.
            </p>
          </div>
        </div>
      </section>
    </>
  )
}
