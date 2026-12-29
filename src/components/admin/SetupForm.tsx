'use client'

import { useState } from 'react'
import { api, errorMessage } from './api'
import { Alert, AuthShell, Field } from './ui'

export function SetupForm() {
  const [setupToken, setSetupToken] = useState('')
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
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
      await api('/api/auth/setup', {
        method: 'POST',
        body: { setup_token: setupToken, username, display_name: displayName, password },
      })
      window.location.reload()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <AuthShell
      title="First-time setup"
      subtitle="Create the first administrator. This page stops working after the account exists. Two-factor authentication is required in the next step."
    >
      {error ? <Alert>{error}</Alert> : null}
      <form onSubmit={submit} className="space-y-4">
        <Field label="Setup token" hint="Value of SETUP_TOKEN from the server environment.">
          <input className="input" type="password" value={setupToken} onChange={(e) => setSetupToken(e.target.value)} required autoComplete="off" />
        </Field>
        <Field label="Username">
          <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} required autoComplete="username" minLength={3} maxLength={40} />
        </Field>
        <Field label="Display name">
          <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required maxLength={80} />
        </Field>
        <Field label="Password" hint="At least 12 characters using three of: lowercase, uppercase, digits, symbols.">
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="new-password" />
        </Field>
        <Field label="Confirm password">
          <input className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" />
        </Field>
        <button type="submit" className="btn btn-accent w-full" disabled={busy}>
          {busy ? 'Creating account…' : 'Create administrator'}
        </button>
      </form>
    </AuthShell>
  )
}
