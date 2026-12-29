'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { api, errorMessage } from './api'
import { Alert, ConfirmDialog, Field, Panel } from './ui'
import type { AdminInfo } from './AdminApp'

type LoginAttempt = { id: string; username: string | null; ip: string | null; success: boolean; reason: string | null; created_at: string }
type AuditLog = {
  id: string
  actor: string | null
  action: string
  entity_type: string | null
  entity_id: string | null
  metadata: Record<string, unknown>
  ip: string | null
  created_at: string
}
type SessionRow = {
  id: string
  admin_id: string
  username: string
  ip: string | null
  user_agent: string | null
  created_at: string
  last_seen_at: string
  expires_at: string
  revoked: boolean
}

function stamp(value: string) {
  return value.replace('T', ' ').slice(0, 19)
}

export function SecurityTab({ admin }: { admin: AdminInfo }) {
  const [data, setData] = useState<{ loginAttempts: LoginAttempt[]; auditLogs: AuditLog[]; sessions: SessionRow[]; currentSessionId: string } | null>(null)
  const [error, setError] = useState('')
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false)
  const [confirmRevoke, setConfirmRevoke] = useState<SessionRow | null>(null)
  const [busy, setBusy] = useState(false)
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [filter, setFilter] = useState<'all' | 'failed'>('all')

  const load = useCallback(async () => {
    try {
      const res = await api<{ loginAttempts: LoginAttempt[]; auditLogs: AuditLog[]; sessions: SessionRow[]; currentSessionId: string }>('/api/admin/security')
      setData(res)
      setError('')
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function revokeAllOthers() {
    setBusy(true)
    try {
      await api('/api/admin/security/sessions', { method: 'DELETE' })
      toast.success('Other sessions ended')
      setConfirmRevokeAll(false)
      await load()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function revokeOne() {
    if (!confirmRevoke) return
    setBusy(true)
    try {
      await api(`/api/admin/security/sessions/${confirmRevoke.id}`, { method: 'DELETE' })
      toast.success('Session ended')
      setConfirmRevoke(null)
      await load()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const attempts = (data?.loginAttempts ?? []).filter((a) => (filter === 'failed' ? !a.success : true))
  const activeSessions = (data?.sessions ?? []).filter((s) => !s.revoked && new Date(s.expires_at).getTime() > Date.now())

  return (
    <div className="space-y-5">
      {error ? <Alert>{error}</Alert> : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <ChangePasswordPanel />
        <TwoFactorPanel onCodes={setRecoveryCodes} />
      </div>

      {recoveryCodes.length > 0 ? (
        <Panel title="New recovery codes" actions={<button type="button" className="btn btn-ghost !py-1.5 !px-3" onClick={() => setRecoveryCodes([])}>Hide codes</button>}>
          <Alert kind="info">Store these codes offline now. They are not shown again.</Alert>
          <ul className="grid grid-cols-2 gap-2 font-mono-ui text-sm">
            {recoveryCodes.map((c) => (
              <li key={c} className="border border-[var(--line-strong)] bg-[var(--bg)] px-3 py-2 text-center select-all">{c}</li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <Panel
        title="Active sessions"
        actions={
          <button type="button" className="btn !py-1.5 !px-3" onClick={() => setConfirmRevokeAll(true)} disabled={activeSessions.filter((s) => s.id !== data?.currentSessionId).length === 0}>
            Log out other sessions
          </button>
        }
      >
        {activeSessions.length === 0 ? (
          <p className="font-mono-ui text-[11px] text-[var(--muted)]">NO ACTIVE SESSIONS DATA.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Session</th>
                  <th>IP</th>
                  <th>Created</th>
                  <th>Last seen</th>
                  <th>Expires</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {activeSessions.map((s) => (
                  <tr key={s.id}>
                    <td className="font-mono-ui text-[10px]">
                      {s.id.slice(0, 8)}…
                      {s.id === data?.currentSessionId ? <span className="ml-2 text-[var(--ok)]">● THIS DEVICE</span> : null}
                      <div className="text-[var(--muted)] normal-case tracking-normal max-w-[220px] truncate">{s.user_agent || 'unknown client'}</div>
                    </td>
                    <td className="font-mono-ui text-[10px]">{s.ip || 'unknown'}</td>
                    <td className="font-mono-ui text-[10px]">{stamp(s.created_at)}</td>
                    <td className="font-mono-ui text-[10px]">{stamp(s.last_seen_at)}</td>
                    <td className="font-mono-ui text-[10px]">{stamp(s.expires_at)}</td>
                    <td className="text-right">
                      {s.id !== data?.currentSessionId && s.admin_id === admin.id ? (
                        <button type="button" className="btn !py-1 !px-2 !border-[var(--accent)] !text-[var(--accent)]" onClick={() => setConfirmRevoke(s)}>End</button>
                      ) : (
                        <span className="font-mono-ui text-[10px] text-[var(--muted)]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel
        title="Login activity"
        actions={
          <div className="flex gap-1">
            <button type="button" className={`btn !py-1 !px-2 ${filter === 'all' ? 'btn-accent' : 'btn-ghost'}`} onClick={() => setFilter('all')}>All</button>
            <button type="button" className={`btn !py-1 !px-2 ${filter === 'failed' ? 'btn-accent' : 'btn-ghost'}`} onClick={() => setFilter('failed')}>Failed only</button>
          </div>
        }
      >
        {attempts.length === 0 ? (
          <p className="font-mono-ui text-[11px] text-[var(--muted)]">NO LOGIN ACTIVITY RECORDED.</p>
        ) : (
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Username</th>
                  <th>IP</th>
                  <th>Result</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {attempts.map((a) => (
                  <tr key={a.id}>
                    <td className="font-mono-ui text-[10px] whitespace-nowrap">{stamp(a.created_at)}</td>
                    <td className="font-mono-ui text-[10px]">{a.username || '—'}</td>
                    <td className="font-mono-ui text-[10px]">{a.ip || 'unknown'}</td>
                    <td className={`font-mono-ui text-[10px] ${a.success ? 'text-[var(--ok)]' : 'text-[var(--accent)]'}`}>{a.success ? 'SUCCESS' : 'FAILED'}</td>
                    <td className="font-mono-ui text-[10px] text-[var(--muted)]">{a.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Audit log">
        {(data?.auditLogs ?? []).length === 0 ? (
          <p className="font-mono-ui text-[11px] text-[var(--muted)]">NO AUDIT ENTRIES.</p>
        ) : (
          <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Details</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {(data?.auditLogs ?? []).map((l) => (
                  <tr key={l.id}>
                    <td className="font-mono-ui text-[10px] whitespace-nowrap">{stamp(l.created_at)}</td>
                    <td className="font-mono-ui text-[10px]">{l.actor || 'system'}</td>
                    <td className="font-mono-ui text-[10px] text-[var(--fg)] whitespace-nowrap">{l.action}</td>
                    <td className="font-mono-ui text-[10px] text-[var(--muted)]">{l.entity_type ? `${l.entity_type}:${(l.entity_id || '').slice(0, 8)}` : '—'}</td>
                    <td className="font-mono-ui text-[10px] text-[var(--muted)] max-w-[320px] truncate" title={JSON.stringify(l.metadata)}>
                      {Object.keys(l.metadata || {}).length > 0 ? JSON.stringify(l.metadata) : '—'}
                    </td>
                    <td className="font-mono-ui text-[10px]">{l.ip || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <ConfirmDialog
        open={confirmRevokeAll}
        title="Log out other sessions?"
        message="Every other active session for your account ends immediately. This device stays signed in."
        confirmLabel="Log out others"
        busy={busy}
        onCancel={() => setConfirmRevokeAll(false)}
        onConfirm={revokeAllOthers}
      />
      <ConfirmDialog
        open={confirmRevoke !== null}
        title="End this session?"
        message="The device using this session is signed out immediately."
        confirmLabel="End session"
        busy={busy}
        onCancel={() => setConfirmRevoke(null)}
        onConfirm={revokeOne}
      />
    </div>
  )
}

function ChangePasswordPanel() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setOk('')
    if (next !== confirmPassword) {
      setError('New passwords do not match.')
      return
    }
    setBusy(true)
    try {
      await api('/api/admin/security/password', { method: 'POST', body: { current_password: current, new_password: next } })
      setCurrent('')
      setNext('')
      setConfirmPassword('')
      setOk('Password changed. All other sessions were logged out.')
      toast.success('Password changed')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Change password">
      {error ? <Alert>{error}</Alert> : null}
      {ok ? <Alert kind="ok">{ok}</Alert> : null}
      <form onSubmit={submit} className="space-y-3">
        <Field label="Current password">
          <input className="input" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" />
        </Field>
        <Field label="New password" hint="At least 12 characters using three character classes.">
          <input className="input" type="password" value={next} onChange={(e) => setNext(e.target.value)} required autoComplete="new-password" />
        </Field>
        <Field label="Confirm new password">
          <input className="input" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required autoComplete="new-password" />
        </Field>
        <button type="submit" className="btn btn-accent" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
        <p className="font-mono-ui text-[10px] text-[var(--muted)] normal-case tracking-normal">All sessions are invalidated after a password change. This browser receives a fresh session.</p>
      </form>
    </Panel>
  )
}

function TwoFactorPanel({ onCodes }: { onCodes: (codes: string[]) => void }) {
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDisable, setConfirmDisable] = useState(false)

  async function run(action: 'regenerate' | 'disable') {
    setError('')
    setBusy(true)
    try {
      const res = await api<{ recovery_codes?: string[] }>('/api/admin/security/2fa', { method: 'POST', body: { action, password, code } })
      if (action === 'regenerate') {
        onCodes(res.recovery_codes ?? [])
        toast.success('Recovery codes regenerated')
        setPassword('')
        setCode('')
      } else {
        toast.success('Two-factor authentication disabled. You must set it up again to use the dashboard.')
        window.location.reload()
      }
      setConfirmDisable(false)
    } catch (err) {
      setError(errorMessage(err))
      setConfirmDisable(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Two-factor authentication">
      {error ? <Alert>{error}</Alert> : null}
      <p className="font-mono-ui text-[10px] text-[var(--ok)] mb-4">● TOTP ACTIVE</p>
      <form
        onSubmit={(e) => { e.preventDefault(); run('regenerate') }}
        className="space-y-3"
      >
        <Field label="Password">
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
        </Field>
        <Field label="Current 6-digit code">
          <input className="input font-mono-ui" value={code} onChange={(e) => setCode(e.target.value)} required inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" />
        </Field>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Checking…' : 'Regenerate recovery codes'}</button>
          <button type="button" className="btn !border-[var(--accent)] !text-[var(--accent)]" onClick={() => setConfirmDisable(true)} disabled={busy}>Disable 2FA</button>
        </div>
        <p className="font-mono-ui text-[10px] text-[var(--muted)] normal-case tracking-normal">
          Requires your password and a current authenticator code. If 2FA is disabled, the dashboard locks until you enroll again.
        </p>
      </form>
      <ConfirmDialog
        open={confirmDisable}
        title="Disable two-factor authentication?"
        message="The dashboard locks immediately and forces you to set up 2FA again before you can manage content."
        confirmLabel="Disable 2FA"
        busy={busy}
        onCancel={() => setConfirmDisable(false)}
        onConfirm={() => run('disable')}
      />
    </Panel>
  )
}
