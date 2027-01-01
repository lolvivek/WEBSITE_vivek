'use client'

import { useEffect, useRef, useState } from 'react'

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => { finished: Promise<void> }
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const current = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
    setTheme(current)
  }, [])

  function apply(next: 'dark' | 'light') {
    setTheme(next)
    document.documentElement.setAttribute('data-theme', next)
    try {
      localStorage.setItem('hydra-theme', next)
    } catch {
      /* storage unavailable */
    }
  }

  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark'
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const doc = document as ViewTransitionDocument
    const rect = buttonRef.current?.getBoundingClientRect()
    /* Animated theme switching: the new theme reveals as a circle
       growing from the toggle (View Transition), so the change has a
       visible origin. Fallback is a colour crossfade in CSS. */
    if (!reduced && doc.startViewTransition && rect) {
      const root = document.documentElement
      root.style.setProperty('--theme-x', `${rect.left + rect.width / 2}px`)
      root.style.setProperty('--theme-y', `${rect.top + rect.height / 2}px`)
      root.classList.add('theme-switching')
      const transition = doc.startViewTransition(() => apply(next))
      transition.finished.finally(() => root.classList.remove('theme-switching'))
    } else {
      apply(next)
    }
  }

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={toggle}
      className="theme-toggle inline-flex items-center min-h-11 px-3.5 rounded border border-[var(--line)] font-semibold text-sm hover:border-[var(--muted)] transition-colors cursor-pointer"
      data-theme-state={theme}
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
      aria-pressed={theme === 'light'}
      title={`Theme: ${theme}`}
    >
      <span className="theme-toggle-mark" aria-hidden="true">
        <span className="theme-toggle-disc" />
      </span>
      {theme === 'dark' ? 'Dark' : 'Light'}
    </button>
  )
}
