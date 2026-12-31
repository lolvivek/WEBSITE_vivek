'use client'

import { useEffect, useState } from 'react'

export function ThemeToggle() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')

  useEffect(() => {
    const current = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
    setTheme(current)
  }, [])

  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    document.documentElement.setAttribute('data-theme', next)
    try {
      localStorage.setItem('hydra-theme', next)
    } catch {
      /* storage unavailable */
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="inline-flex items-center min-h-11 px-3.5 rounded border border-[var(--line)] font-semibold text-sm hover:border-[var(--muted)] transition-colors cursor-pointer"
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
      title={`Theme: ${theme}`}
    >
      <span className="text-[var(--accent)] mr-1.5" aria-hidden>◐</span>
      {theme === 'dark' ? 'Dark' : 'Light'}
    </button>
  )
}
