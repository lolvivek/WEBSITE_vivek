'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import type { SiteSettings } from '@/lib/types'
import { ThemeToggle } from '@/components/ThemeToggle'

const NAV = [
  { href: '/', label: 'Home' },
  { href: '/projects', label: 'Projects' },
  { href: '/projects?cat=minecraft', label: 'Minecraft' },
  { href: '/downloads', label: 'Downloads' },
  { href: '/changelog', label: 'Changelog' },
  { href: '/about', label: 'About' },
]

export function LogoMark() {
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <polygon points="16,2 28,11 23,28 9,28 4,11" fill="none" stroke="var(--accent)" strokeWidth="2.5" />
      <circle cx="16" cy="16" r="3.5" fill="var(--accent)" />
    </svg>
  )
}

export function Header({ settings }: { settings: SiteSettings }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const menuBtnRef = useRef<HTMLButtonElement>(null)
  const firstLinkRef = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    setOpen(false)
    setSearch(window.location.search)
  }, [pathname])

  useEffect(() => {
    if (!open) return
    firstLinkRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        menuBtnRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const isActive = (href: string) => {
    const [path, query] = href.split('?')
    if (query) return pathname === path && search.includes(query)
    if (path === '/') return pathname === '/'
    if (path === '/projects' && search.includes('cat=minecraft')) return false
    return pathname === path || pathname.startsWith(`${path}/`)
  }

  return (
    <header className="sticky top-0 z-50 border-b border-[var(--line)] bg-[var(--bg)]/95 backdrop-blur">
      <div className="shell flex items-center gap-5 min-h-16">
        <Link href="/" className="flex items-center gap-2.5 shrink-0 min-h-11" aria-label="HYDRA home">
          <LogoMark />
          <span className="leading-none">
            <span className="block font-extrabold tracking-[0.14em] text-[1.1rem]">{settings.site_title}</span>
            <span className="block font-mono-ui text-[9px] text-[var(--muted)] mt-1">Project hub</span>
          </span>
        </Link>
        <nav aria-label="Main" className="hidden lg:flex items-center gap-1 mx-auto">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? 'page' : undefined}
              className={clsx(
                'px-3.5 min-h-11 inline-flex items-center rounded font-semibold text-[0.95rem] border border-transparent transition-colors',
                isActive(item.href)
                  ? 'bg-[var(--panel-2)] border-[var(--line)] text-[var(--fg)] shadow-[inset_0_-2px_0_var(--accent)]'
                  : 'text-[var(--muted)] hover:text-[var(--fg)] hover:bg-[var(--panel-2)]',
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2 ml-auto lg:ml-0">
          <a
            href="https://github.com/lolvivek"
            rel="noopener"
            className="hidden sm:inline-flex items-center min-h-11 px-3.5 rounded border border-[var(--line)] font-semibold text-sm hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
          >
            GitHub
          </a>
          <ThemeToggle />
          <button
            ref={menuBtnRef}
            type="button"
            className="lg:hidden inline-flex items-center justify-center min-w-11 min-h-11 rounded border border-[var(--line)] bg-[var(--panel-2)] text-lg cursor-pointer"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? '✕' : '☰'}
          </button>
        </div>
      </div>
      {open ? (
        <nav id="mobile-menu" aria-label="Mobile" className="lg:hidden border-t border-[var(--line)] bg-[var(--panel)]">
          <div className="shell py-3">
            {NAV.map((item, i) => (
              <Link
                key={item.href}
                ref={i === 0 ? firstLinkRef : undefined}
                href={item.href}
                aria-current={isActive(item.href) ? 'page' : undefined}
                className="flex items-center min-h-12 font-bold border-b border-[var(--line)] last:border-b-0"
                onClick={() => setOpen(false)}
              >
                {item.label}
              </Link>
            ))}
            <a
              href="https://github.com/lolvivek"
              rel="noopener"
              className="flex items-center min-h-12 font-bold"
            >
              GitHub
            </a>
          </div>
        </nav>
      ) : null}
    </header>
  )
}
