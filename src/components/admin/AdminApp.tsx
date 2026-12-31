'use client'

import { useState } from 'react'
import clsx from 'clsx'
import { toast } from 'sonner'
import { api, errorMessage } from './api'
import { ProjectsTab } from './ProjectsTab'
import { DownloadsTab } from './DownloadsTab'
import { ContentTab } from './ContentTab'
import { SecurityTab } from './SecurityTab'
import { AdminsTab } from './AdminsTab'

export interface AdminInfo {
  id: string
  username: string
  display_name: string
  role: string
  permissions: string[]
  totp_enabled: boolean
}

type Tab = 'projects' | 'downloads' | 'content' | 'security' | 'admins'

export function AdminApp({ admin, secret }: { admin: AdminInfo; secret: string }) {
  const can = (perm: string) => admin.permissions.includes('*') || admin.permissions.includes(perm)
  const [tab, setTab] = useState<Tab>('projects')
  const [loggingOut, setLoggingOut] = useState(false)

  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: 'projects', label: 'Projects', show: can('projects.write') || admin.permissions.includes('*') },
    { id: 'downloads', label: 'Downloads', show: can('downloads.write') || admin.permissions.includes('*') },
    { id: 'content', label: 'Content', show: can('content.write') || admin.permissions.includes('*') },
    { id: 'security', label: 'Security', show: can('security.write') },
    { id: 'admins', label: 'Admins', show: can('security.write') },
  ]

  async function logout() {
    setLoggingOut(true)
    try {
      await api('/api/auth/logout', { method: 'POST' })
    } catch (err) {
      toast.error(errorMessage(err))
    }
    window.location.assign('/')
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <header className="sticky top-0 z-40 border-b border-[var(--line)] bg-[var(--bg)]">
        <div className="max-w-[1280px] mx-auto px-4 md:px-6 flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="flex items-center gap-2.5">
            <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden="true">
              <polygon points="16,2 28,11 23,28 9,28 4,11" fill="none" stroke="var(--accent)" strokeWidth="2.5" />
              <circle cx="16" cy="16" r="3.5" fill="var(--accent)" />
            </svg>
            <span className="font-extrabold tracking-[0.14em]">HYDRA</span>
            <span className="text-sm text-[var(--muted)]">Admin dashboard</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono-ui text-[10px] text-[var(--muted)] hidden sm:inline">
              {admin.username} · {admin.role}
            </span>
            <a href="/" target="_blank" rel="noreferrer" className="btn btn-ghost">View site ↗</a>
            <button type="button" onClick={logout} className="btn" disabled={loggingOut}>
              {loggingOut ? 'Leaving…' : 'Log out'}
            </button>
          </div>
        </div>
        <nav aria-label="Dashboard sections" className="max-w-[1280px] mx-auto px-4 md:px-6 flex gap-1 overflow-x-auto no-scrollbar">
          {tabs.filter((t) => t.show).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
              className={clsx(
                'font-semibold text-sm px-4 min-h-11 border-b-2 -mb-px cursor-pointer transition-colors whitespace-nowrap',
                tab === t.id
                  ? 'border-[var(--accent)] text-[var(--fg)]'
                  : 'border-transparent text-[var(--muted)] hover:text-[var(--fg)]',
              )}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="max-w-[1280px] mx-auto px-4 md:px-6 py-6 md:py-8">
        {tab === 'projects' ? <ProjectsTab canWrite={can('projects.write')} /> : null}
        {tab === 'downloads' ? <DownloadsTab canWrite={can('downloads.write')} /> : null}
        {tab === 'content' ? <ContentTab canWrite={can('content.write')} /> : null}
        {tab === 'security' ? <SecurityTab admin={admin} /> : null}
        {tab === 'admins' ? <AdminsTab currentAdminId={admin.id} /> : null}
      </main>

      <footer className="max-w-[1280px] mx-auto px-4 md:px-6 pb-8">
        <p className="text-sm text-[var(--muted)]">
          Admin route: /{secret}. Keep it private. All actions are audit logged.
        </p>
      </footer>
    </div>
  )
}
