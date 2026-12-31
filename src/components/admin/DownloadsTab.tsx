'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { api, errorMessage, readCookie, uploadConfig, uploadViaBlob } from './api'
import { Alert, ConfirmDialog, Field, Panel } from './ui'
import { formatBytes, formatDate, type AdminDownload, type AdminVersion } from '@/lib/types'

type ProjectOption = { id: string; name: string; slug: string }

function today() {
  return new Date().toISOString().slice(0, 10)
}

export function DownloadsTab({ canWrite }: { canWrite: boolean }) {
  const [downloads, setDownloads] = useState<AdminDownload[]>([])
  const [projects, setProjects] = useState<ProjectOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editingItem, setEditingItem] = useState<AdminDownload | 'new' | null>(null)
  const [editingVersion, setEditingVersion] = useState<AdminVersion | null>(null)
  const [confirm, setConfirm] = useState<{ kind: 'download' | 'version'; id: string; label: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const [d, p] = await Promise.all([
        api<{ downloads: AdminDownload[] }>('/api/admin/downloads'),
        api<{ projects: ProjectOption[] }>('/api/admin/projects'),
      ])
      setDownloads(d.downloads)
      setProjects(p.projects.map((x) => ({ id: x.id, name: x.name, slug: x.slug })))
      setError('')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function togglePublished(d: AdminDownload) {
    try {
      await api(`/api/admin/downloads/${d.id}`, { method: 'PATCH', body: { is_published: !d.is_published } })
      toast.success(d.is_published ? 'Download unpublished' : 'Download published')
      await load()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function patchVersion(v: AdminVersion, body: Record<string, unknown>, message: string) {
    try {
      const res = await api<{ downloads: AdminDownload[] }>(`/api/admin/versions/${v.id}`, { method: 'PATCH', body })
      setDownloads(res.downloads)
      toast.success(message)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function doDelete() {
    if (!confirm) return
    setBusy(true)
    try {
      if (confirm.kind === 'download') {
        await api(`/api/admin/downloads/${confirm.id}`, { method: 'DELETE' })
      } else {
        await api(`/api/admin/versions/${confirm.id}`, { method: 'DELETE' })
      }
      toast.success('Deleted')
      setConfirm(null)
      await load()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <Panel
        title="Downloads"
        actions={
          canWrite && !editingItem ? (
            <button type="button" className="btn btn-accent !py-1.5 !px-3" onClick={() => setEditingItem('new')}>+ New download</button>
          ) : null
        }
      >
        {error ? <Alert>{error}</Alert> : null}
        {loading ? (
          <p className="font-mono-ui text-[11px] text-[var(--muted)]">LOADING…</p>
        ) : downloads.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No downloads yet. Create a download item, then upload a ZIP version and publish it.</p>
        ) : (
          <p className="text-sm text-[var(--muted)]">
            Uploaded ZIP files stay private until you publish both the download item and the version. Publishing the latest version makes it the primary download button.
          </p>
        )}
      </Panel>

      {editingItem && canWrite ? (
        <DownloadItemForm
          key={editingItem === 'new' ? 'new' : editingItem.id}
          item={editingItem === 'new' ? undefined : editingItem}
          projects={projects}
          onCancel={() => setEditingItem(null)}
          onSaved={async () => { setEditingItem(null); await load() }}
        />
      ) : null}

      {downloads.map((d) => (
        <section key={d.id} className="border border-[var(--line-strong)] bg-[var(--panel)]">
          <header className="flex flex-wrap items-start justify-between gap-3 p-4 border-b border-[var(--line)]">
            <div>
              <p className="font-mono-ui text-[10px] text-[var(--muted)]">
                {d.project_name}{d.platform ? ` / ${d.platform}` : ''}
              </p>
              <h3 className="text-lg font-bold tracking-tight mt-0.5">{d.title}</h3>
              {d.description ? <p className="text-sm text-[var(--muted)] mt-1 max-w-[80ch]">{d.description}</p> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`font-mono-ui text-[10px] px-2 py-1 border ${d.is_published ? 'border-[var(--ok)] text-[var(--ok)]' : 'border-[var(--line-strong)] text-[var(--muted)]'}`}>
                {d.is_published ? '● PUBLISHED' : '○ DRAFT'}
              </span>
              {canWrite ? (
                <>
                  <button type="button" className="btn !py-1 !px-2" onClick={() => setEditingItem(d)}>Edit</button>
                  <button type="button" className="btn !py-1 !px-2" onClick={() => togglePublished(d)}>
                    {d.is_published ? 'Unpublish' : 'Publish'}
                  </button>
                  <button
                    type="button"
                    className="btn !py-1 !px-2 !border-[var(--accent)] !text-[var(--accent)]"
                    onClick={() => setConfirm({ kind: 'download', id: d.id, label: `download "${d.title}" and all its versions and ZIP files` })}
                  >
                    Delete
                  </button>
                </>
              ) : null}
            </div>
          </header>

          <div className="p-4 space-y-4">
            {d.all_versions.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">No versions uploaded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Version</th>
                      <th>File</th>
                      <th>Released</th>
                      <th>State</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.all_versions.map((v) => (
                      <tr key={v.id}>
                        <td className="font-mono-ui text-[11px]">V{v.version}</td>
                        <td>
                          <div className="text-xs">{v.file_name}</div>
                          <div className="font-mono-ui text-[10px] text-[var(--muted)]">{formatBytes(v.file_size_bytes)} · {v.sha256.slice(0, 12)}…</div>
                        </td>
                        <td className="font-mono-ui text-[10px]">{formatDate(v.release_date)}</td>
                        <td>
                          <div className="flex flex-wrap gap-1">
                            <span className={`font-mono-ui text-[10px] px-1.5 py-0.5 border ${v.is_published ? 'border-[var(--ok)] text-[var(--ok)]' : 'border-[var(--line-strong)] text-[var(--muted)]'}`}>
                              {v.is_published ? 'PUBLISHED' : 'DRAFT'}
                            </span>
                            {v.is_latest ? <span className="font-mono-ui text-[10px] px-1.5 py-0.5 border border-[var(--accent)] text-[var(--accent)]">LATEST</span> : null}
                          </div>
                        </td>
                        <td>
                          {canWrite ? (
                            <div className="flex flex-wrap justify-end gap-1.5">
                              <button type="button" className="btn !py-1 !px-2" onClick={() => setEditingVersion(v)}>Edit</button>
                              <button type="button" className="btn !py-1 !px-2" onClick={() => patchVersion(v, { is_published: !v.is_published }, v.is_published ? 'Version unpublished' : 'Version published')}>
                                {v.is_published ? 'Unpublish' : 'Publish'}
                              </button>
                              {!v.is_latest ? (
                                <button type="button" className="btn !py-1 !px-2" onClick={() => patchVersion(v, { is_latest: true }, 'Marked as latest')}>Set latest</button>
                              ) : null}
                              <button
                                type="button"
                                className="btn !py-1 !px-2 !border-[var(--accent)] !text-[var(--accent)]"
                                onClick={() => setConfirm({ kind: 'version', id: v.id, label: `version ${v.version} (${v.file_name})` })}
                              >
                                Delete
                              </button>
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {canWrite ? <UploadVersionForm downloadId={d.id} onUploaded={load} /> : null}
          </div>
        </section>
      ))}

      {editingVersion && canWrite ? (
        <VersionEditor
          key={editingVersion.id}
          version={editingVersion}
          onCancel={() => setEditingVersion(null)}
          onSaved={async (list) => { setDownloads(list); setEditingVersion(null) }}
        />
      ) : null}

      <ConfirmDialog
        open={confirm !== null}
        title="Delete download?"
        message={`This permanently deletes ${confirm?.label} from the database and storage. This cannot be undone.`}
        confirmLabel="Delete permanently"
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={doDelete}
      />
    </div>
  )
}

function DownloadItemForm({
  item,
  projects,
  onCancel,
  onSaved,
}: {
  item?: AdminDownload
  projects: ProjectOption[]
  onCancel: () => void
  onSaved: () => void
}) {
  const [projectId, setProjectId] = useState(item?.project_id ?? projects[0]?.id ?? '')
  const [title, setTitle] = useState(item?.title ?? '')
  const [description, setDescription] = useState(item?.description ?? '')
  const [platform, setPlatform] = useState(item?.platform ?? '')
  const [sortOrder, setSortOrder] = useState(String(item?.sort_order ?? 0))
  const [published, setPublished] = useState(item?.is_published ?? false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const body = { title: title.trim(), description: description.trim(), platform: platform.trim(), sort_order: Number(sortOrder) || 0, is_published: published }
      if (item) {
        await api(`/api/admin/downloads/${item.id}`, { method: 'PATCH', body })
        toast.success('Download item saved')
      } else {
        await api('/api/admin/downloads', { method: 'POST', body: { ...body, project_id: projectId } })
        toast.success('Download item created. Now upload a ZIP version.')
      }
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title={item ? `Edit download: ${item.title}` : 'New download item'}>
      {error ? <Alert>{error}</Alert> : null}
      <form onSubmit={save} className="grid gap-4 md:grid-cols-2">
        <Field label="Project">
          <select className="input" value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={Boolean(item)} required>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Download title">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={140} placeholder="e.g. Modpack ZIP (Forge 1.20.1)" />
        </Field>
        <Field label="Platform / target" hint="Optional, e.g. Windows, Linux, Minecraft 1.20.1">
          <input className="input" value={platform} onChange={(e) => setPlatform(e.target.value)} maxLength={60} />
        </Field>
        <Field label="Sort order">
          <input className="input" type="number" min={0} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
        </Field>
        <Field label="Description" className="md:col-span-2">
          <textarea className="input min-h-[70px]" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} />
        </Field>
        <label className="flex items-center gap-2.5 text-sm md:col-span-2 cursor-pointer">
          <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} className="w-4 h-4 accent-[var(--accent)]" />
          Publish this download item on the public site (versions are published separately)
        </label>
        <div className="md:col-span-2 flex gap-2">
          <button type="submit" className="btn btn-accent" disabled={busy}>{busy ? 'Saving…' : item ? 'Save changes' : 'Create download'}</button>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </Panel>
  )
}

function UploadVersionForm({ downloadId, onUploaded }: { downloadId: string; onUploaded: () => Promise<void> }) {
  const [version, setVersion] = useState('')
  const [releaseDate, setReleaseDate] = useState(today())
  const [changelog, setChangelog] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function upload(e: React.FormEvent) {
    e.preventDefault()
    if (!file) return
    setError('')
    setBusy(true)
    try {
      const config = await uploadConfig()
      if (file.size > config.maxZipMb * 1024 * 1024) {
        throw new Error(`ZIP file exceeds the ${config.maxZipMb} MB limit for this deployment`)
      }
      if (config.storageDriver === 'blob') {
        await uploadViaBlob(file, {
          kind: 'version',
          downloadId,
          version: version.trim(),
          releaseDate,
          changelog,
        })
        toast.success(`Version ${version} uploaded as a draft. Publish it when ready.`)
        setVersion('')
        setChangelog('')
        setFile(null)
        await onUploaded()
        return
      }
      const params = new URLSearchParams({ version: version.trim(), release_date: releaseDate, changelog })
      const res = await fetch(`/api/admin/downloads/${downloadId}/versions?${params.toString()}`, {
        method: 'POST',
        headers: {
          'x-csrf-token': readCookie('hydra_csrf'),
          'x-file-name': encodeURIComponent(file.name),
          'Content-Type': 'application/zip',
        },
        body: file,
        credentials: 'same-origin',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`)
      toast.success(`Version ${version} uploaded as a draft. Publish it when ready.`)
      setVersion('')
      setChangelog('')
      setFile(null)
      await onUploaded()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={upload} className="border border-[var(--line)] bg-[var(--bg)] p-4">
      <p className="label">Upload new ZIP version</p>
      {error ? <Alert>{error}</Alert> : null}
      <div className="grid gap-3 md:grid-cols-[140px_160px_1fr]">
        <Field label="Version">
          <input className="input font-mono-ui" value={version} onChange={(e) => setVersion(e.target.value)} required placeholder="1.0.0" maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9._+\-]*" />
        </Field>
        <Field label="Release date">
          <input className="input font-mono-ui" type="date" value={releaseDate} onChange={(e) => setReleaseDate(e.target.value)} required />
        </Field>
        <Field label="Changelog (optional)">
          <input className="input" value={changelog} onChange={(e) => setChangelog(e.target.value)} maxLength={8000} placeholder="What changed in this version" />
        </Field>
        <Field label="ZIP file" className="md:col-span-2">
          <input
            type="file"
            accept=".zip,application/zip"
            required
            className="text-xs file:btn file:!py-1.5 file:!px-3 file:mr-2 max-w-full"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </Field>
        <div className="flex items-end">
          <button type="submit" className="btn btn-accent w-full" disabled={busy || !file}>
            {busy ? 'Uploading & validating…' : '↑ Upload ZIP'}
          </button>
        </div>
      </div>
      <p className="font-mono-ui text-[10px] text-[var(--muted)] mt-3 normal-case tracking-normal">
        Only .zip files, up to 256 MB on Oracle or 100 MB on Vercel. The archive is validated (type, entry count, declared size, path safety, compression ratio) and stored under a random name in private storage. It is never extracted or executed. New uploads start as drafts.
      </p>
    </form>
  )
}

function VersionEditor({
  version,
  onCancel,
  onSaved,
}: {
  version: AdminVersion
  onCancel: () => void
  onSaved: (downloads: AdminDownload[]) => void
}) {
  const [form, setForm] = useState({
    version: version.version,
    release_date: version.release_date.slice(0, 10),
    changelog: version.changelog,
    install_instructions: version.install_instructions,
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const res = await api<{ downloads: AdminDownload[] }>(`/api/admin/versions/${version.id}`, { method: 'PATCH', body: form })
      toast.success('Version saved')
      onSaved(res.downloads)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title={`Edit version ${version.version}`} actions={<button type="button" className="btn btn-ghost !py-1.5 !px-3" onClick={onCancel}>Close editor</button>}>
      {error ? <Alert>{error}</Alert> : null}
      <form onSubmit={save} className="grid gap-4 md:grid-cols-2">
        <Field label="Version">
          <input className="input font-mono-ui" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} required />
        </Field>
        <Field label="Release date">
          <input className="input font-mono-ui" type="date" value={form.release_date} onChange={(e) => setForm({ ...form, release_date: e.target.value })} required />
        </Field>
        <Field label="Changelog" className="md:col-span-2">
          <textarea className="input min-h-[100px]" value={form.changelog} onChange={(e) => setForm({ ...form, changelog: e.target.value })} maxLength={8000} />
        </Field>
        <Field label="Installation instructions for this version" className="md:col-span-2">
          <textarea className="input min-h-[110px]" value={form.install_instructions} onChange={(e) => setForm({ ...form, install_instructions: e.target.value })} maxLength={10000} />
        </Field>
        <div className="md:col-span-2 flex gap-2">
          <button type="submit" className="btn btn-accent" disabled={busy}>{busy ? 'Saving…' : 'Save version'}</button>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </Panel>
  )
}
