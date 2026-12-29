'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { api, errorMessage } from './api'
import { Alert, ConfirmDialog, Field, Panel } from './ui'
import type { Announcement, ChangelogEntry, SiteSettings } from '@/lib/types'

type ProjectOption = { id: string; name: string; slug: string }

export function ContentTab({ canWrite }: { canWrite: boolean }) {
  const [settings, setSettings] = useState<SiteSettings | null>(null)
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [changelogs, setChangelogs] = useState<ChangelogEntry[]>([])
  const [projects, setProjects] = useState<ProjectOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await api<{
        settings: SiteSettings
        announcements: Announcement[]
        changelogs: ChangelogEntry[]
        projects: ProjectOption[]
      }>('/api/admin/content')
      setSettings(res.settings)
      setAnnouncements(res.announcements)
      setChangelogs(res.changelogs)
      setProjects(res.projects)
      setError('')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  if (loading) return <p className="font-mono-ui text-[11px] text-[var(--muted)]">LOADING…</p>

  return (
    <div className="space-y-5">
      {error ? <Alert>{error}</Alert> : null}
      {settings ? <SettingsForm settings={settings} onSaved={setSettings} canWrite={canWrite} /> : null}
      <AnnouncementsPanel items={announcements} onChange={setAnnouncements} canWrite={canWrite} />
      <ChangelogsPanel items={changelogs} projects={projects} onChange={setChangelogs} canWrite={canWrite} />
    </div>
  )
}

function SettingsForm({ settings, onSaved, canWrite }: { settings: SiteSettings; onSaved: (s: SiteSettings) => void; canWrite: boolean }) {
  const [form, setForm] = useState<SiteSettings>(settings)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function set<K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const res = await api<{ settings: SiteSettings }>('/api/admin/settings', { method: 'PUT', body: form })
      onSaved(res.settings)
      toast.success('Website settings saved')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Homepage content & website settings">
      {error ? <Alert>{error}</Alert> : null}
      <form onSubmit={save} className="grid gap-4 md:grid-cols-2">
        <Field label="Site title">
          <input className="input" value={form.site_title} onChange={(e) => set('site_title', e.target.value)} required maxLength={60} disabled={!canWrite} />
        </Field>
        <Field label="Owner name">
          <input className="input" value={form.owner_name} onChange={(e) => set('owner_name', e.target.value)} required maxLength={60} disabled={!canWrite} />
        </Field>
        <Field label="Hero kicker" hint="Small status line above the hero title.">
          <input className="input" value={form.hero_kicker} onChange={(e) => set('hero_kicker', e.target.value)} maxLength={80} disabled={!canWrite} />
        </Field>
        <Field label="Hero title">
          <input className="input" value={form.hero_title} onChange={(e) => set('hero_title', e.target.value)} required maxLength={120} disabled={!canWrite} />
        </Field>
        <Field label="Hero subtitle" className="md:col-span-2">
          <textarea className="input min-h-[70px]" value={form.hero_subtitle} onChange={(e) => set('hero_subtitle', e.target.value)} maxLength={600} disabled={!canWrite} />
        </Field>
        <Field label="About heading">
          <input className="input" value={form.about_title} onChange={(e) => set('about_title', e.target.value)} required maxLength={40} disabled={!canWrite} />
        </Field>
        <Field label="Contact heading">
          <input className="input" value={form.contact_title} onChange={(e) => set('contact_title', e.target.value)} required maxLength={40} disabled={!canWrite} />
        </Field>
        <Field label="About text" className="md:col-span-2">
          <textarea className="input min-h-[130px]" value={form.about_body} onChange={(e) => set('about_body', e.target.value)} maxLength={4000} disabled={!canWrite} />
        </Field>
        <Field label="Contact text" className="md:col-span-2">
          <textarea className="input min-h-[70px]" value={form.contact_body} onChange={(e) => set('contact_body', e.target.value)} maxLength={1000} disabled={!canWrite} />
        </Field>
        <Field label="Contact email" hint="Public email address. Leave empty to hide it.">
          <input className="input" type="email" value={form.contact_email} onChange={(e) => set('contact_email', e.target.value)} maxLength={200} disabled={!canWrite} />
        </Field>
        <Field label="Footer note">
          <input className="input" value={form.footer_note} onChange={(e) => set('footer_note', e.target.value)} maxLength={200} disabled={!canWrite} />
        </Field>
        {canWrite ? (
          <div className="md:col-span-2">
            <button type="submit" className="btn btn-accent" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
          </div>
        ) : null}
      </form>
    </Panel>
  )
}

type AnnouncementForm = { title: string; body: string; is_published: boolean }

function AnnouncementsPanel({
  items,
  onChange,
  canWrite,
}: {
  items: Announcement[]
  onChange: (items: Announcement[]) => void
  canWrite: boolean
}) {
  const [editing, setEditing] = useState<Announcement | 'new' | null>(null)
  const [confirm, setConfirm] = useState<Announcement | null>(null)
  const [busy, setBusy] = useState(false)

  async function remove() {
    if (!confirm) return
    setBusy(true)
    try {
      await api(`/api/admin/announcements/${confirm.id}`, { method: 'DELETE' })
      onChange(items.filter((a) => a.id !== confirm.id))
      setConfirm(null)
      toast.success('Announcement deleted')
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel
      title="Announcements"
      actions={canWrite && !editing ? <button type="button" className="btn btn-accent !py-1.5 !px-3" onClick={() => setEditing('new')}>+ New announcement</button> : null}
    >
      <p className="text-sm text-[var(--muted)] mb-4">Published announcements appear in a notice bar at the top of the homepage.</p>
      {editing && canWrite ? (
        <AnnouncementForm
          key={editing === 'new' ? 'new' : editing.id}
          item={editing === 'new' ? undefined : editing}
          onCancel={() => setEditing(null)}
          onSaved={(saved) => {
            onChange(editing === 'new' ? [saved, ...items] : items.map((a) => (a.id === saved.id ? saved : a)))
            setEditing(null)
          }}
        />
      ) : null}
      {items.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No announcements.</p>
      ) : (
        <ul className="divide-y divide-[var(--line)] border border-[var(--line)]">
          {items.map((a) => (
            <li key={a.id} className="p-3 flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className={`font-mono-ui text-[10px] ${a.is_published ? 'text-[var(--ok)]' : 'text-[var(--muted)]'}`}>
                    {a.is_published ? '● PUBLISHED' : '○ HIDDEN'}
                  </span>
                  <span className="font-semibold">{a.title}</span>
                </div>
                {a.body ? <p className="text-sm text-[var(--muted)] mt-1 max-w-[80ch]">{a.body}</p> : null}
              </div>
              {canWrite ? (
                <div className="flex gap-1.5">
                  <button type="button" className="btn !py-1 !px-2" onClick={() => setEditing(a)}>Edit</button>
                  <button type="button" className="btn !py-1 !px-2 !border-[var(--accent)] !text-[var(--accent)]" onClick={() => setConfirm(a)}>Delete</button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={confirm !== null}
        title="Delete announcement?"
        message={`This permanently deletes "${confirm?.title}".`}
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={remove}
      />
    </Panel>
  )
}

function AnnouncementForm({ item, onCancel, onSaved }: { item?: Announcement; onCancel: () => void; onSaved: (a: Announcement) => void }) {
  const [form, setForm] = useState<AnnouncementForm>({ title: item?.title ?? '', body: item?.body ?? '', is_published: item?.is_published ?? false })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const res = item
        ? await api<{ announcement: Announcement }>(`/api/admin/announcements/${item.id}`, { method: 'PATCH', body: form })
        : await api<{ announcement: Announcement }>('/api/admin/announcements', { method: 'POST', body: form })
      toast.success('Announcement saved')
      onSaved(res.announcement)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="border border-[var(--line)] bg-[var(--bg)] p-4 mb-4 space-y-3">
      {error ? <Alert>{error}</Alert> : null}
      <Field label="Title">
        <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required maxLength={140} />
      </Field>
      <Field label="Body">
        <textarea className="input min-h-[70px]" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} maxLength={8000} />
      </Field>
      <label className="flex items-center gap-2.5 text-sm cursor-pointer">
        <input type="checkbox" checked={form.is_published} onChange={(e) => setForm({ ...form, is_published: e.target.checked })} className="w-4 h-4 accent-[var(--accent)]" />
        Publish on homepage
      </label>
      <div className="flex gap-2">
        <button type="submit" className="btn btn-accent !py-1.5 !px-3" disabled={busy}>{busy ? 'Saving…' : 'Save announcement'}</button>
        <button type="button" className="btn btn-ghost !py-1.5 !px-3" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

type ChangelogForm = {
  project_id: string
  version: string
  title: string
  body: string
  released_at: string
  is_published: boolean
}

function ChangelogsPanel({
  items,
  projects,
  onChange,
  canWrite,
}: {
  items: ChangelogEntry[]
  projects: ProjectOption[]
  onChange: (items: ChangelogEntry[]) => void
  canWrite: boolean
}) {
  const [editing, setEditing] = useState<ChangelogEntry | 'new' | null>(null)
  const [confirm, setConfirm] = useState<ChangelogEntry | null>(null)
  const [busy, setBusy] = useState(false)

  async function remove() {
    if (!confirm) return
    setBusy(true)
    try {
      await api(`/api/admin/changelogs/${confirm.id}`, { method: 'DELETE' })
      onChange(items.filter((c) => c.id !== confirm.id))
      setConfirm(null)
      toast.success('Changelog entry deleted')
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel
      title="Changelog"
      actions={canWrite && !editing ? <button type="button" className="btn btn-accent !py-1.5 !px-3" onClick={() => setEditing('new')}>+ New entry</button> : null}
    >
      <p className="text-sm text-[var(--muted)] mb-4">Hub entries (no project) appear in the homepage changelog. Project entries appear on the project detail page.</p>
      {editing && canWrite ? (
        <ChangelogForm
          key={editing === 'new' ? 'new' : editing.id}
          item={editing === 'new' ? undefined : editing}
          projects={projects}
          onCancel={() => setEditing(null)}
          onSaved={(saved) => {
            onChange(editing === 'new' ? [saved, ...items] : items.map((c) => (c.id === saved.id ? saved : c)))
            setEditing(null)
          }}
        />
      ) : null}
      {items.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No changelog entries.</p>
      ) : (
        <ul className="divide-y divide-[var(--line)] border border-[var(--line)]">
          {items.map((c) => (
            <li key={c.id} className="p-3 flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 font-mono-ui text-[10px] text-[var(--muted)]">
                  <span>{c.released_at.slice(0, 10)}</span>
                  {c.version ? <span className="text-[var(--fg)]">V{c.version}</span> : null}
                  <span>{c.project_name || 'HUB'}</span>
                  {!c.is_published ? <span className="text-[var(--accent)]">○ HIDDEN</span> : null}
                </div>
                <div className="font-semibold mt-1">{c.title}</div>
                {c.body ? <p className="text-sm text-[var(--muted)] mt-1 max-w-[80ch] whitespace-pre-line">{c.body}</p> : null}
              </div>
              {canWrite ? (
                <div className="flex gap-1.5">
                  <button type="button" className="btn !py-1 !px-2" onClick={() => setEditing(c)}>Edit</button>
                  <button type="button" className="btn !py-1 !px-2 !border-[var(--accent)] !text-[var(--accent)]" onClick={() => setConfirm(c)}>Delete</button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={confirm !== null}
        title="Delete changelog entry?"
        message={`This permanently deletes "${confirm?.title}".`}
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={remove}
      />
    </Panel>
  )
}

function ChangelogForm({
  item,
  projects,
  onCancel,
  onSaved,
}: {
  item?: ChangelogEntry
  projects: ProjectOption[]
  onCancel: () => void
  onSaved: (c: ChangelogEntry) => void
}) {
  const [form, setForm] = useState<ChangelogForm>({
    project_id: item?.project_id ?? '',
    version: item?.version ?? '',
    title: item?.title ?? '',
    body: item?.body ?? '',
    released_at: item ? item.released_at.slice(0, 10) : new Date().toISOString().slice(0, 10),
    is_published: item?.is_published ?? true,
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const body = { ...form, project_id: form.project_id || null }
      const res = item
        ? await api<{ changelog: ChangelogEntry }>(`/api/admin/changelogs/${item.id}`, { method: 'PATCH', body })
        : await api<{ changelog: ChangelogEntry }>('/api/admin/changelogs', { method: 'POST', body })
      toast.success('Changelog saved')
      onSaved(res.changelog)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="border border-[var(--line)] bg-[var(--bg)] p-4 mb-4 grid gap-3 md:grid-cols-2">
      {error ? <div className="md:col-span-2"><Alert>{error}</Alert></div> : null}
      <Field label="Project">
        <select className="input" value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })}>
          <option value="">— Hub (homepage changelog) —</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </Field>
      <Field label="Version" hint="Optional, e.g. 1.0.0">
        <input className="input font-mono-ui" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} maxLength={40} />
      </Field>
      <Field label="Title">
        <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required maxLength={160} />
      </Field>
      <Field label="Release date">
        <input className="input font-mono-ui" type="date" value={form.released_at} onChange={(e) => setForm({ ...form, released_at: e.target.value })} required />
      </Field>
      <Field label="Body" className="md:col-span-2">
        <textarea className="input min-h-[100px]" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} maxLength={10000} />
      </Field>
      <label className="flex items-center gap-2.5 text-sm cursor-pointer">
        <input type="checkbox" checked={form.is_published} onChange={(e) => setForm({ ...form, is_published: e.target.checked })} className="w-4 h-4 accent-[var(--accent)]" />
        Published
      </label>
      <div className="md:col-span-2 flex gap-2">
        <button type="submit" className="btn btn-accent !py-1.5 !px-3" disabled={busy}>{busy ? 'Saving…' : 'Save entry'}</button>
        <button type="button" className="btn btn-ghost !py-1.5 !px-3" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}
