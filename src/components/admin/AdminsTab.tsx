'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { api, errorMessage } from './api'
import { Alert, ConfirmDialog, Field, Panel } from './ui'
import { formatDate } from '@/lib/types'

type AdminRow = {
  id: string
  username: string
  display_name: string
  role: 'owner' | 'editor'
  is_active: boolean
  totp_enabled: boolean
  created_at: string
  last_login_at: string | null
}

export function AdminsTab({ currentAdminId }: { currentAdminId: string }) {
  const [admins, setAdmins] = useState<AdminRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [confirmDeactivate, setConfirmDeactivate] = useState<AdminRow | null>(null)
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await api<{ admins: AdminRow[] }>('/api/admin/admins')
      setAdmins(res.admins)
      setError('')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function update(row: AdminRow, body: { role?: string; is_active?: boolean }, message: string) {
    setBusy(row.id)
    try {
      await api(`/api/admin/admins/${row.id}`, { method: 'PATCH', body })
      toast.success(message)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy('')
      setConfirmDeactivate(null)
      await load()
    }
  }

  return (
    <div className="space-y-5">
      <Panel
        title="Admins"
        actions={
          !showCreate ? (
            <button type="button" className="btn btn-accent !py-1.5 !px-3" onClick={() => setShowCreate(true)}>+ New admin</button>
          ) : null
        }
      >
        {error ? <Alert>{error}</Alert> : null}
        {loading ? (
          <p className="font-mono-ui text-[11px] text-[var(--muted)]">LOADING…</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Admin</th>
                  <th>Role</th>
                  <th>2FA</th>
                  <th>State</th>
                  <th>Last login</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {admins.map((a) => {
                  const isSelf = a.id === currentAdminId
                  const rowBusy = busy === a.id
                  return (
                    <tr key={a.id}>
                      <td>
                        <div className="font-semibold">
                          {a.display_name}
                          {isSelf ? <span className="font-mono-ui text-[10px] text-[var(--ok)] ml-2">● YOU</span> : null}
                        </div>
                        <div className="font-mono-ui text-[10px] text-[var(--muted)]">
                          {a.username} · since {formatDate(a.created_at)}
                        </div>
                      </td>
                      <td>
                        <select
                          className="input !py-1 !px-2 !text-xs font-mono-ui"
                          aria-label={`Role for ${a.username}`}
                          value={a.role}
                          disabled={isSelf || rowBusy}
                          onChange={(e) => update(a, { role: e.target.value }, `${a.username} is now ${e.target.value === 'owner' ? 'an owner' : 'an editor'}`)}
                        >
                          <option value="editor">Editor</option>
                          <option value="owner">Owner</option>
                        </select>
                      </td>
                      <td>
                        <span className={`font-mono-ui text-[10px] ${a.totp_enabled ? 'text-[var(--ok)]' : 'text-[var(--muted)]'}`}>
                          {a.totp_enabled ? '● ACTIVE' : '○ NOT ENROLLED'}
                        </span>
                      </td>
                      <td>
                        <span className={`font-mono-ui text-[10px] px-1.5 py-0.5 border ${a.is_active ? 'border-[var(--ok)] text-[var(--ok)]' : 'border-[var(--accent)] text-[var(--accent)]'}`}>
                          {a.is_active ? 'ACTIVE' : 'DEACTIVATED'}
                        </span>
                      </td>
                      <td className="font-mono-ui text-[10px]">
                        {a.last_login_at ? formatDate(a.last_login_at) : 'Never'}
                      </td>
                      <td>
                        <div className="flex justify-end gap-1.5">
                          {isSelf ? (
                            <span className="font-mono-ui text-[10px] text-[var(--muted)] self-center">—</span>
                          ) : a.is_active ? (
                            <button
                              type="button"
                              className="btn !py-1 !px-2 !border-[var(--accent)] !text-[var(--accent)]"
                              disabled={rowBusy}
                              onClick={() => setConfirmDeactivate(a)}
                            >
                              Deactivate
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn !py-1 !px-2"
                              disabled={rowBusy}
                              onClick={() => update(a, { is_active: true }, `${a.username} reactivated`)}
                            >
                              Reactivate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="font-mono-ui text-[10px] text-[var(--muted)] normal-case tracking-normal mt-4">
          Owners can manage everything. Editors can manage projects, downloads and content. Role changes apply on the
          next request. Deactivating an account signs it out everywhere and blocks sign-in until you reactivate it.
          You cannot change your own role or deactivate your own account.
        </p>
      </Panel>

      {showCreate ? (
        <CreateAdminForm
          onCancel={() => setShowCreate(false)}
          onCreated={async (username) => {
            setShowCreate(false)
            toast.success(`${username} created. They must set up 2FA at first sign-in.`)
            await load()
          }}
        />
      ) : null}

      <ConfirmDialog
        open={confirmDeactivate !== null}
        title="Deactivate admin?"
        message={`This signs "${confirmDeactivate?.username}" out on every device and blocks new sign-ins. Projects, downloads and audit history stay intact. You can reactivate the account later.`}
        confirmLabel="Deactivate account"
        busy={busy !== ''}
        onCancel={() => setConfirmDeactivate(null)}
        onConfirm={() => { if (confirmDeactivate) update(confirmDeactivate, { is_active: false }, `${confirmDeactivate.username} deactivated`) }}
      />
    </div>
  )
}

function CreateAdminForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (username: string) => void }) {
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [role, setRole] = useState<'editor' | 'owner'>('editor')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }
    setBusy(true)
    try {
      const res = await api<{ admin: AdminRow }>('/api/admin/admins', {
        method: 'POST',
        body: { username: username.trim(), display_name: displayName.trim(), password, role },
      })
      onCreated(res.admin.username)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="New admin" actions={<button type="button" className="btn btn-ghost !py-1.5 !px-3" onClick={onCancel}>Close</button>}>
      {error ? <Alert>{error}</Alert> : null}
      <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
        <Field label="Username" hint="Letters, digits, dot, underscore and hyphen. Used to sign in.">
          <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} required autoComplete="off" minLength={3} maxLength={40} />
        </Field>
        <Field label="Display name">
          <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required maxLength={80} />
        </Field>
        <Field label="Role">
          <select className="input" value={role} onChange={(e) => setRole(e.target.value as 'editor' | 'owner')}>
            <option value="editor">Editor — projects, downloads, content</option>
            <option value="owner">Owner — everything, including security and admins</option>
          </select>
        </Field>
        <div />
        <Field label="Password" hint="At least 12 characters using three of: lowercase, uppercase, digits, symbols. Share it with the admin by a safe channel.">
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="new-password" />
        </Field>
        <Field label="Confirm password">
          <input className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" />
        </Field>
        <div className="md:col-span-2 flex flex-wrap gap-2">
          <button type="submit" className="btn btn-accent" disabled={busy}>{busy ? 'Creating…' : 'Create admin'}</button>
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
          <span className="font-mono-ui text-[10px] text-[var(--muted)] self-center normal-case tracking-normal">
            The new account has no 2FA yet. The dashboard forces 2FA setup at first sign-in.
          </span>
        </div>
      </form>
    </Panel>
  )
}
