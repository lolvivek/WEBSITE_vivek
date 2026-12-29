'use client'

import { useState } from 'react'
import { api, errorMessage } from './api'
import { Alert, AuthShell, Field } from './ui'

export function LoginForm() {
  const [step, setStep] = useState<'password' | 'totp'>('password')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const res = await api<{ step: string }>('/api/auth/login', {
        method: 'POST',
        body: { username, password },
      })
      if (res.step === 'totp') {
        setStep('totp')
        setBusy(false)
        return
      }
      window.location.reload()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await api('/api/auth/2fa', { method: 'POST', body: { code } })
      window.location.reload()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  if (step === 'totp') {
    return (
      <AuthShell title="Two-factor check" subtitle="Enter the 6-digit code from your authenticator app. You can also enter a recovery code.">
        {error ? <Alert>{error}</Alert> : null}
        <form onSubmit={submitCode} className="space-y-4">
          <Field label="Verification code">
            <input
              className="input font-mono-ui !text-lg tracking-[0.25em]"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              autoFocus
              autoComplete="one-time-code"
              inputMode="text"
              maxLength={20}
              placeholder="000000"
            />
          </Field>
          <button type="submit" className="btn btn-accent w-full" disabled={busy}>
            {busy ? 'Verifying…' : 'Verify and sign in'}
          </button>
          <button
            type="button"
            className="btn btn-ghost w-full"
            onClick={() => { setStep('password'); setCode(''); setError('') }}
            disabled={busy}
          >
            ← Start again
          </button>
        </form>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Sign in" subtitle="Private administration area.">
      {error ? <Alert>{error}</Alert> : null}
      <form onSubmit={submitPassword} className="space-y-4">
        <Field label="Username">
          <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} required autoComplete="username" maxLength={64} />
        </Field>
        <Field label="Password">
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" maxLength={256} />
        </Field>
        <button type="submit" className="btn btn-accent w-full" disabled={busy}>
          {busy ? 'Checking…' : 'Continue'}
        </button>
        <p className="font-mono-ui text-[10px] text-[var(--muted)]">
          REPEATED FAILED ATTEMPTS LOCK THE ACCOUNT TEMPORARILY.
        </p>
      </form>
    </AuthShell>
  )
}
