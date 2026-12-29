'use client'

import { useEffect, useState } from 'react'
import { api, errorMessage } from './api'
import { Alert, AuthShell, Field } from './ui'

export function EnrollForm() {
  const [secret, setSecret] = useState('')
  const [qr, setQr] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let cancelled = false
    api<{ secret: string; qr: string }>('/api/auth/enroll', { method: 'POST', body: { action: 'begin' } })
      .then((res) => {
        if (cancelled) return
        setSecret(res.secret)
        setQr(res.qr)
      })
      .catch((err) => { if (!cancelled) setError(errorMessage(err)) })
    return () => { cancelled = true }
  }, [])

  async function confirm(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const res = await api<{ recovery_codes: string[] }>('/api/auth/enroll', { method: 'POST', body: { action: 'confirm', code } })
      setRecoveryCodes(res.recovery_codes)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (recoveryCodes.length > 0) {
    return (
      <AuthShell title="Recovery codes" subtitle="Store these codes offline now. Each code works once and is the only way to sign in if you lose your authenticator app. They are not shown again.">
        <Alert kind="info">All codes are single use.</Alert>
        <ul className="grid grid-cols-2 gap-2 font-mono-ui text-sm">
          {recoveryCodes.map((c) => (
            <li key={c} className="border border-[var(--line-strong)] bg-[var(--bg)] px-3 py-2 text-center select-all">{c}</li>
          ))}
        </ul>
        <div className="flex gap-2 mt-5">
          <button
            type="button"
            className="btn flex-1"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(recoveryCodes.join('\n'))
                setCopied(true)
              } catch {
                setError('Copy failed. Select the codes and copy them manually.')
              }
            }}
          >
            {copied ? 'Copied' : 'Copy codes'}
          </button>
          <button type="button" className="btn btn-accent flex-1" onClick={() => window.location.reload()}>
            Continue to dashboard
          </button>
        </div>
        {error ? <p className="text-sm text-[var(--accent)] mt-3">{error}</p> : null}
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Set up 2FA" subtitle="Two-factor authentication is required before the dashboard opens. Scan the QR code with an authenticator app, then enter the 6-digit code.">
      {error ? <Alert>{error}</Alert> : null}
      {qr ? (
        <div className="flex flex-col items-center gap-4">
          <div className="bg-white p-2 border border-[var(--line-strong)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="Two-factor authentication QR code" width={220} height={220} />
          </div>
          <div className="w-full">
            <p className="label">Manual setup key</p>
            <code className="block border border-[var(--line-strong)] bg-[var(--bg)] px-3 py-2 font-mono-ui text-xs break-all select-all">{secret}</code>
          </div>
          <form onSubmit={confirm} className="w-full space-y-4">
            <Field label="6-digit code">
              <input
                className="input font-mono-ui !text-lg tracking-[0.25em]"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                autoFocus
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
              />
            </Field>
            <button type="submit" className="btn btn-accent w-full" disabled={busy}>
              {busy ? 'Checking…' : 'Enable 2FA'}
            </button>
          </form>
        </div>
      ) : !error ? (
        <p className="font-mono-ui text-[11px] text-[var(--muted)]">GENERATING SECRET…</p>
      ) : null}
    </AuthShell>
  )
}
