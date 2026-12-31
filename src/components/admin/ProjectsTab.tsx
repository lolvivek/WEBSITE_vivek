'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { api, errorMessage, uploadConfig, uploadViaBlob } from './api'
import { Alert, ConfirmDialog, Field, Panel } from './ui'
import { PROJECT_STATUSES, STATUS_LABELS, type AdminProject, type ProjectStatus, type Screenshot } from '@/lib/types'

type FormState = {
  slug: string
  name: string
  short_description: string
  description: string
  status: ProjectStatus
  tech_stack: string
  features: string
  featured: boolean
  version_info: string
  install_instructions: string
  sort_order: string
}

function toForm(p?: AdminProject): FormState {
  return {
    slug: p?.slug ?? '',
    name: p?.name ?? '',
    short_description: p?.short_description ?? '',
    description: p?.description ?? '',
    status: p?.status ?? 'concept',
    tech_stack: p?.tech_stack.join(', ') ?? '',
    features: p?.features.join('\n') ?? '',
    featured: p?.featured ?? false,
    version_info: p?.version_info ?? '',
    install_instructions: p?.install_instructions ?? '',
    sort_order: String(p?.sort_order ?? 0),
  }
}

export function ProjectsTab({ canWrite }: { canWrite: boolean }) {
  const [projects, setProjects] = useState<AdminProject[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<AdminProject | 'new' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<AdminProject | null>(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await api<{ projects: AdminProject[] }>('/api/admin/projects')
      setProjects(res.projects)
      setError('')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function doDelete() {
    if (!confirmDelete) return
    setDeleting(true)
    try {
      await api(`/api/admin/projects/${confirmDelete.id}`, { method: 'DELETE' })
      toast.success(`Deleted project ${confirmDelete.name}`)
      setConfirmDelete(null)
      if (editing !== 'new' && editing?.id === confirmDelete.id) setEditing(null)
      await load()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-5">
      <Panel
        title="Projects"
        actions={
          canWrite && !editing ? (
            <button type="button" className="btn btn-accent !py-1.5 !px-3" onClick={() => setEditing('new')}>+ New project</button>
          ) : null
        }
      >
        {error ? <Alert>{error}</Alert> : null}
        {loading ? (
          <p className="font-mono-ui text-[11px] text-[var(--muted)]">LOADING…</p>
        ) : projects.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No projects yet. Create the first project.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Status</th>
                  <th>Featured</th>
                  <th>Tech</th>
                  <th>Screens</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="font-semibold">{p.name}</div>
                      <div className="font-mono-ui text-[10px] text-[var(--muted)]">/{p.slug}</div>
                    </td>
                    <td>
                      <span className={`font-mono-ui text-[10px] status-${p.status}`}>● {STATUS_LABELS[p.status]}</span>
                    </td>
                    <td className="font-mono-ui text-[10px]">{p.featured ? 'YES' : 'NO'}</td>
                    <td className="text-[var(--muted)] text-xs">{p.tech_stack.join(', ') || '—'}</td>
                    <td className="font-mono-ui text-[10px]">{p.screenshots.length}</td>
                    <td>
                      <div className="flex justify-end gap-1.5">
                        <a href={`/projects/${p.slug}`} target="_blank" rel="noreferrer" className="btn btn-ghost !py-1 !px-2">View</a>
                        {canWrite ? (
                          <>
                            <button type="button" className="btn !py-1 !px-2" onClick={() => setEditing(p)}>Edit</button>
                            <button type="button" className="btn !py-1 !px-2 !border-[var(--accent)] !text-[var(--accent)]" onClick={() => setConfirmDelete(p)}>Delete</button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {editing && canWrite ? (
        <ProjectEditor
          key={editing === 'new' ? 'new' : editing.id}
          project={editing === 'new' ? undefined : editing}
          onCancel={() => setEditing(null)}
          onSaved={async (saved) => {
            await load()
            if (editing === 'new') setEditing(saved)
          }}
        />
      ) : null}

      <ConfirmDialog
        open={confirmDelete !== null}
        title="Delete project?"
        message={`This permanently deletes "${confirmDelete?.name}", its screenshots, downloads, ZIP files and changelog entries. This cannot be undone.`}
        confirmLabel="Delete project"
        busy={deleting}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={doDelete}
      />
    </div>
  )
}

function ProjectEditor({
  project,
  onCancel,
  onSaved,
}: {
  project?: AdminProject
  onCancel: () => void
  onSaved: (saved: AdminProject) => void
}) {
  const [form, setForm] = useState<FormState>(() => toForm(project))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [screenshots, setScreenshots] = useState<Screenshot[]>(project?.screenshots ?? [])
  const [coverUrl, setCoverUrl] = useState<string | null>(project?.cover_url ?? null)
  const [uploading, setUploading] = useState('')
  const [shotCaption, setShotCaption] = useState('')
  const [shotFile, setShotFile] = useState<File | null>(null)

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const payload = {
      slug: form.slug.trim().toLowerCase(),
      name: form.name.trim(),
      short_description: form.short_description.trim(),
      description: form.description.trim(),
      status: form.status,
      tech_stack: form.tech_stack.split(',').map((s) => s.trim()).filter(Boolean),
      features: form.features.split('\n').map((s) => s.trim()).filter(Boolean),
      featured: form.featured,
      version_info: form.version_info.trim(),
      install_instructions: form.install_instructions.trim(),
      sort_order: Number(form.sort_order) || 0,
    }
    try {
      const res = project
        ? await api<{ project: AdminProject }>(`/api/admin/projects/${project.id}`, { method: 'PATCH', body: payload })
        : await api<{ project: AdminProject }>('/api/admin/projects', { method: 'POST', body: payload })
      toast.success(project ? 'Project saved' : 'Project created. You can now add images and downloads.')
      onSaved(res.project)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function uploadCover(file: File) {
    if (!project) return
    setUploading('cover')
    try {
      const config = await uploadConfig()
      const res = config.storageDriver === 'blob'
        ? await uploadViaBlob<{ cover_url: string }>(file, { kind: 'cover', projectId: project.id })
        : await api<{ cover_url: string }>(`/api/admin/projects/${project.id}/cover`, { method: 'POST', formData: (() => { const fd = new FormData(); fd.append('file', file); return fd })() })
      setCoverUrl(res.cover_url)
      toast.success('Cover updated')
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setUploading('')
    }
  }

  async function removeCover() {
    if (!project) return
    setUploading('cover-remove')
    try {
      await api(`/api/admin/projects/${project.id}/cover`, { method: 'DELETE' })
      setCoverUrl(null)
      toast.success('Cover removed')
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setUploading('')
    }
  }

  async function uploadScreenshot(e: React.FormEvent) {
    e.preventDefault()
    if (!project || !shotFile) return
    setUploading('screenshot')
    try {
      const config = await uploadConfig()
      const res = config.storageDriver === 'blob'
        ? await uploadViaBlob<{ screenshot: Screenshot }>(shotFile, { kind: 'screenshot', projectId: project.id, caption: shotCaption })
        : await api<{ screenshot: Screenshot }>(`/api/admin/projects/${project.id}/screenshots`, { method: 'POST', formData: (() => { const fd = new FormData(); fd.append('file', shotFile); fd.append('caption', shotCaption); return fd })() })
      setScreenshots((s) => [...s, res.screenshot])
      setShotFile(null)
      setShotCaption('')
      toast.success('Screenshot added')
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setUploading('')
    }
  }

  async function deleteScreenshot(id: string) {
    try {
      await api(`/api/admin/screenshots/${id}`, { method: 'DELETE' })
      setScreenshots((s) => s.filter((x) => x.id !== id))
      toast.success('Screenshot deleted')
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <Panel
      title={project ? `Edit project: ${project.name}` : 'New project'}
      actions={<button type="button" className="btn btn-ghost !py-1.5 !px-3" onClick={onCancel}>Close editor</button>}
    >
      {error ? <Alert>{error}</Alert> : null}
      <form onSubmit={save} className="grid gap-4 md:grid-cols-2">
        <Field label="Name">
          <input className="input" value={form.name} onChange={(e) => set('name', e.target.value)} required maxLength={100} />
        </Field>
        <Field label="URL slug" hint="Lowercase letters, digits and hyphens. Used as /projects/slug">
          <input className="input font-mono-ui" value={form.slug} onChange={(e) => set('slug', e.target.value)} required pattern="[a-z0-9]+(-[a-z0-9]+)*" />
        </Field>
        <Field label="Short description" className="md:col-span-2" hint="Shown on cards and in the project index.">
          <input className="input" value={form.short_description} onChange={(e) => set('short_description', e.target.value)} required maxLength={300} />
        </Field>
        <Field label="Status">
          <select className="input" value={form.status} onChange={(e) => set('status', e.target.value as ProjectStatus)}>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s]}</option>
            ))}
          </select>
        </Field>
        <Field label="Sort order" hint="Lower numbers appear first.">
          <input className="input" type="number" min={0} max={10000} value={form.sort_order} onChange={(e) => set('sort_order', e.target.value)} />
        </Field>
        <Field label="Full description" className="md:col-span-2" hint="Plain text. Line breaks are kept.">
          <textarea className="input min-h-[130px]" value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={20000} />
        </Field>
        <Field label="Technology stack" hint="Comma separated, e.g. Python, LLM APIs, SQLite">
          <input className="input" value={form.tech_stack} onChange={(e) => set('tech_stack', e.target.value)} />
        </Field>
        <Field label="Version information" hint="Shown on the project page, e.g. 'v1.2 released' or 'Pre-release'.">
          <input className="input" value={form.version_info} onChange={(e) => set('version_info', e.target.value)} maxLength={300} />
        </Field>
        <Field label="Features / scope" className="md:col-span-2" hint="One feature per line. Mark unfinished items honestly.">
          <textarea className="input min-h-[100px]" value={form.features} onChange={(e) => set('features', e.target.value)} />
        </Field>
        <Field label="Installation instructions" className="md:col-span-2" hint="General steps shown on the project page. Per-version steps are set in Downloads.">
          <textarea className="input min-h-[100px]" value={form.install_instructions} onChange={(e) => set('install_instructions', e.target.value)} maxLength={10000} />
        </Field>
        <label className="flex items-center gap-2.5 text-sm md:col-span-2 cursor-pointer">
          <input type="checkbox" checked={form.featured} onChange={(e) => set('featured', e.target.checked)} className="w-4 h-4 accent-[var(--accent)]" />
          Featured project (shown in the homepage carousel)
        </label>
        <div className="md:col-span-2 flex gap-2">
          <button type="submit" className="btn btn-accent" disabled={busy}>{busy ? 'Saving…' : project ? 'Save changes' : 'Create project'}</button>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
        </div>
      </form>

      <div className="mt-8 pt-6 border-t border-[var(--line)] grid gap-6 lg:grid-cols-2">
        <div>
          <p className="label">Cover image (PNG / JPEG / WebP, max 5 MB)</p>
          {!project ? (
            <p className="text-sm text-[var(--muted)]">Save the project first, then upload a cover.</p>
          ) : (
            <>
              <div className="aspect-[16/10] border border-[var(--line-strong)] bg-[var(--panel-2)] overflow-hidden max-w-md">
                {coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={coverUrl} alt="Project cover" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center font-mono-ui text-[10px] text-[var(--muted)]">[ NO COVER ]</div>
                )}
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                <label className="btn !py-1.5 !px-3 cursor-pointer">
                  {uploading === 'cover' ? 'Uploading…' : coverUrl ? 'Replace cover' : 'Upload cover'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    disabled={uploading !== ''}
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadCover(f); e.target.value = '' }}
                  />
                </label>
                {coverUrl ? (
                  <button type="button" className="btn btn-ghost !py-1.5 !px-3" onClick={removeCover} disabled={uploading !== ''}>Remove cover</button>
                ) : null}
              </div>
            </>
          )}
        </div>

        <div>
          <p className="label">Screenshots</p>
          {!project ? (
            <p className="text-sm text-[var(--muted)]">Save the project first, then upload screenshots.</p>
          ) : (
            <>
              {screenshots.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No screenshots uploaded.</p>
              ) : (
                <ul className="grid grid-cols-2 gap-2 mb-3">
                  {screenshots.map((s) => (
                    <li key={s.id} className="border border-[var(--line)] bg-[var(--bg)]">
                      <div className="aspect-[16/10] overflow-hidden bg-[var(--panel-2)]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={s.image_url} alt={s.caption || 'Screenshot'} className="w-full h-full object-cover" />
                      </div>
                      <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                        <span className="text-xs text-[var(--muted)] truncate">{s.caption || 'No caption'}</span>
                        <button type="button" className="btn !py-0.5 !px-1.5 !border-[var(--accent)] !text-[var(--accent)] text-[10px]" onClick={() => deleteScreenshot(s.id)}>Remove</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <form onSubmit={uploadScreenshot} className="space-y-2">
                <input className="input" value={shotCaption} onChange={(e) => setShotCaption(e.target.value)} placeholder="Caption (optional)" maxLength={200} />
                <div className="flex gap-2">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    required
                    className="text-xs file:btn file:!py-1.5 file:!px-3 file:mr-2 max-w-full"
                    onChange={(e) => setShotFile(e.target.files?.[0] ?? null)}
                  />
                  <button type="submit" className="btn !py-1.5 !px-3" disabled={uploading !== '' || !shotFile}>
                    {uploading === 'screenshot' ? 'Uploading…' : 'Add'}
                  </button>
                </div>
                <p className="font-mono-ui text-[10px] text-[var(--muted)] normal-case tracking-normal">PNG, JPEG or WebP. Max 5 MB. Only real screenshots — no mockups.</p>
              </form>
            </>
          )}
        </div>
      </div>
    </Panel>
  )
}
