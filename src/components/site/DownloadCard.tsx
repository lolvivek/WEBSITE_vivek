import Link from 'next/link'
import { formatBytes, formatDate, type PublicDownload } from '@/lib/types'

export function DownloadCard({
  download,
  showProject = false,
}: {
  download: PublicDownload
  showProject?: boolean
}) {
  const latest = download.versions[0]
  const older = download.versions.slice(1)
  if (!latest) return null

  return (
    <article
      className="border border-[var(--line)] rounded-md bg-[var(--panel)] flex flex-col overflow-hidden"
      id={`download-${download.id}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-3 p-5 border-b border-[var(--line)]">
        <div>
          <p className="eyebrow !mb-1">
            {showProject ? (
              <Link href={`/projects/${download.project_slug}#downloads`} className="hover:underline underline-offset-2">
                {download.project_name}
              </Link>
            ) : (
              'Download'
            )}
            {download.platform ? ` · ${download.platform}` : ''}
          </p>
          <h3 className="heading text-[1.4rem]">{download.title}</h3>
        </div>
        <span className="tag" style={{ color: 'var(--ok)', borderColor: 'var(--ok)' }}>
          Available
        </span>
      </header>

      {download.description ? (
        <p className="px-5 pt-4 text-sm prose-plain">{download.description}</p>
      ) : null}

      <div className="p-5 mt-auto grid gap-4">
        <div className="border border-[var(--line)] rounded bg-[var(--panel-2)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="eyebrow !mb-0">Latest version</span>
            <span className="font-mono-ui text-[10px] text-[var(--muted)]">SHA-256 stored on upload</span>
          </div>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="heading text-[1.9rem] leading-none">{`v${latest.version}`}</div>
              <div className="font-mono-ui text-[10px] text-[var(--muted)] mt-2 break-all">
                {latest.file_name}
              </div>
            </div>
            <a href={`/api/download/${latest.id}`} className="btn btn-accent">
              Download ZIP
            </a>
          </div>
          <dl className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-px bg-[var(--line)] border border-[var(--line)] rounded overflow-hidden">
            <div className="bg-[var(--panel)] p-3">
              <dt className="font-mono-ui text-[10px] text-[var(--muted)]">Size</dt>
              <dd className="mt-1 font-semibold">{formatBytes(latest.file_size_bytes)}</dd>
            </div>
            <div className="bg-[var(--panel)] p-3">
              <dt className="font-mono-ui text-[10px] text-[var(--muted)]">Released</dt>
              <dd className="mt-1 font-semibold">{formatDate(latest.release_date)}</dd>
            </div>
            <div className="bg-[var(--panel)] p-3 col-span-2 sm:col-span-1">
              <dt className="font-mono-ui text-[10px] text-[var(--muted)]">SHA-256</dt>
              <dd className="mt-1 font-mono text-[12px] truncate" title={latest.sha256}>
                {latest.sha256.slice(0, 16)}…
              </dd>
            </div>
          </dl>
          {latest.changelog ? (
            <div className="mt-4">
              <p className="label">Changelog for v{latest.version}</p>
              <p className="prose-plain text-sm">{latest.changelog}</p>
            </div>
          ) : null}
          {latest.install_instructions ? (
            <div className="mt-4">
              <p className="label">Installation</p>
              <p className="prose-plain text-sm">{latest.install_instructions}</p>
            </div>
          ) : null}
        </div>

        {older.length > 0 ? (
          <div>
            <p className="label">Previous versions</p>
            <ul className="border border-[var(--line)] rounded divide-y divide-[var(--line)]">
              {older.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
                  <span className="font-mono text-[13px]">
                    {`v${v.version}`}
                    <span className="text-[var(--muted)] ml-2">{formatDate(v.release_date)}</span>
                    <span className="text-[var(--muted)] ml-2">{formatBytes(v.file_size_bytes)}</span>
                  </span>
                  <a href={`/api/download/${v.id}`} className="btn btn-ghost !min-h-11 !px-3.5">
                    Download
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </article>
  )
}
