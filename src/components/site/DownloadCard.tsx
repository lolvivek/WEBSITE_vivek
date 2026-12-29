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
    <article className="border border-[var(--line-strong)] bg-[var(--panel)] flex flex-col" id={`download-${download.id}`}>
      <header className="flex flex-wrap items-start justify-between gap-3 p-5 border-b border-[var(--line)]">
        <div>
          <p className="font-mono-ui text-[10px] text-[var(--muted)]">
            {showProject ? (
              <Link href={`/projects/${download.project_slug}#downloads`} className="hover:text-[var(--fg)] underline underline-offset-2">
                {download.project_name}
              </Link>
            ) : (
              'DOWNLOAD'
            )}
            {download.platform ? ` / ${download.platform}` : ''}
          </p>
          <h3 className="macro text-[1.5rem] mt-1">{download.title}</h3>
        </div>
        <span className="font-mono-ui text-[10px] px-2 py-1 border border-[var(--ok)] text-[var(--ok)]">
          ● AVAILABLE
        </span>
      </header>

      {download.description ? (
        <p className="px-5 pt-4 text-sm text-[var(--muted)] prose-plain">{download.description}</p>
      ) : null}

      <div className="p-5 mt-auto grid gap-4">
        <div className="border border-[var(--line)] bg-[var(--bg)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono-ui text-[10px] text-[var(--accent)]">[ LATEST VERSION ]</span>
            <span className="font-mono-ui text-[10px] text-[var(--muted)]">SHA-256 VERIFIED ON UPLOAD</span>
          </div>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="macro text-[2rem] leading-none">{`V${latest.version}`}</div>
              <div className="font-mono-ui text-[10px] text-[var(--muted)] mt-2">
                {latest.file_name}
              </div>
            </div>
            <a href={`/api/download/${latest.id}`} className="btn btn-accent">
              ↓ Download ZIP
            </a>
          </div>
          <dl className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-px bg-[var(--line)] border border-[var(--line)] font-mono-ui text-[10px]">
            <div className="bg-[var(--bg)] p-2.5">
              <dt className="text-[var(--muted)]">SIZE</dt>
              <dd className="mt-1 text-[12px]">{formatBytes(latest.file_size_bytes)}</dd>
            </div>
            <div className="bg-[var(--bg)] p-2.5">
              <dt className="text-[var(--muted)]">RELEASED</dt>
              <dd className="mt-1 text-[12px]">{formatDate(latest.release_date)}</dd>
            </div>
            <div className="bg-[var(--bg)] p-2.5 col-span-2 sm:col-span-1">
              <dt className="text-[var(--muted)]">CHECKSUM</dt>
              <dd className="mt-1 text-[12px] truncate" title={latest.sha256}>{latest.sha256.slice(0, 16)}…</dd>
            </div>
          </dl>
          {latest.changelog ? (
            <div className="mt-4">
              <p className="label">Changelog / v{latest.version}</p>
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
            <ul className="border border-[var(--line)] divide-y divide-[var(--line)]">
              {older.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
                  <span className="font-mono-ui text-[11px]">
                    {`V${v.version}`}
                    <span className="text-[var(--muted)] ml-2">{formatDate(v.release_date)}</span>
                    <span className="text-[var(--muted)] ml-2">{formatBytes(v.file_size_bytes)}</span>
                  </span>
                  <a href={`/api/download/${v.id}`} className="btn btn-ghost !py-1 !px-2.5">
                    ↓ Download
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
