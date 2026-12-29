'use client'

import { useEffect, useRef } from 'react'
import clsx from 'clsx'

export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10 bg-[var(--bg)]">
      <div className="w-full max-w-md">
        <div className="flex items-center gap-2.5 mb-6">
          <span className="inline-block w-3 h-3 bg-[var(--accent)]" aria-hidden />
          <span className="font-mono-ui text-[11px] text-[var(--muted)]">PROJECT HUB // CONTROL</span>
        </div>
        <div className="border border-[var(--line-strong)] bg-[var(--panel)] p-6">
          <p className="font-mono-ui text-[10px] text-[var(--accent)]">[ {title.toUpperCase()} ]</p>
          <h1 className="macro text-[2.2rem] mt-2">{title}</h1>
          {subtitle ? <p className="text-sm text-[var(--muted)] mt-3">{subtitle}</p> : null}
          <div className="mt-6">{children}</div>
        </div>
        <p className="font-mono-ui text-[10px] text-[var(--muted)] mt-4">SECURE ADMIN ACCESS / HTTPS ONLY IN PRODUCTION</p>
      </div>
    </div>
  )
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'info' | 'ok'; children: React.ReactNode }) {
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={clsx(
        'border px-3 py-2.5 text-sm mb-4',
        kind === 'error' && 'border-[var(--accent)] text-[var(--accent)]',
        kind === 'ok' && 'border-[var(--ok)] text-[var(--ok)]',
        kind === 'info' && 'border-[var(--line-strong)] text-[var(--muted)]',
      )}
    >
      {children}
    </div>
  )
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <label className={clsx('block', className)}>
      <span className="label">{label}</span>
      {children}
      {hint ? <span className="block font-mono-ui text-[10px] text-[var(--muted)] mt-1 normal-case tracking-normal">{hint}</span> : null}
    </label>
  )
}

export function Panel({
  title,
  actions,
  children,
  className,
}: {
  title: string
  actions?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={clsx('border border-[var(--line-strong)] bg-[var(--panel)]', className)}>
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--line)]">
        <h2 className="font-mono-ui text-[11px] text-[var(--fg)]">[ {title.toUpperCase()} ]</h2>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </header>
      <div className="p-4">{children}</div>
    </section>
  )
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  busy?: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      className="confirm-dialog"
      aria-labelledby="confirm-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onCancel()
      }}
    >
      <div className="p-5">
        <p className="font-mono-ui text-[10px] text-[var(--accent)]">[ CONFIRM ACTION ]</p>
        <h2 id="confirm-title" className="macro text-[1.6rem] mt-2">{title}</h2>
        <p className="text-sm text-[var(--muted)] mt-3">{message}</p>
        <div className="flex justify-end gap-2 mt-6">
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-accent" onClick={onConfirm} disabled={busy}>
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  )
}
