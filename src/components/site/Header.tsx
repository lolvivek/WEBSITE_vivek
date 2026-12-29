import Link from 'next/link'
import type { SiteSettings } from '@/lib/types'
import { ThemeToggle } from '@/components/ThemeToggle'

const NAV = [
  { href: '/#projects', label: 'Projects' },
  { href: '/#downloads', label: 'Downloads' },
  { href: '/#changelog', label: 'Changelog' },
  { href: '/#about', label: 'About' },
  { href: '/#contact', label: 'Contact' },
]

export function Header({ settings }: { settings: SiteSettings }) {
  return (
    <header className="sticky top-0 z-50 border-b-2 border-[var(--fg)] bg-[var(--bg)]">
      <div className="shell flex items-center justify-between gap-4 h-14">
        <Link href="/" className="flex items-center gap-2.5 shrink-0" aria-label="Home">
          <span className="inline-block w-3 h-3 bg-[var(--accent)]" aria-hidden />
          <span className="macro text-[1.05rem] tracking-[-0.02em]">{settings.site_title}</span>
          <span className="font-mono-ui text-[10px] text-[var(--muted)] hidden sm:inline">®</span>
        </Link>
        <nav aria-label="Main" className="hidden md:flex items-center gap-6">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="font-mono-ui text-[11px] text-[var(--muted)] hover:text-[var(--fg)] hover:underline underline-offset-4 decoration-[var(--accent)] decoration-2 transition-colors"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <a
            href="/downloads"
            className="font-mono-ui text-[11px] px-2.5 py-1.5 border border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] transition-colors hidden sm:inline-block"
          >
            ↓ Downloads
          </a>
          <ThemeToggle />
        </div>
      </div>
      <nav aria-label="Sections" className="md:hidden border-t border-[var(--line)] overflow-x-auto no-scrollbar">
        <div className="shell flex items-center gap-5 py-2 whitespace-nowrap">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="font-mono-ui text-[10px] text-[var(--muted)] hover:text-[var(--fg)]"
            >
              {item.label}
            </Link>
          ))}
        </div>
      </nav>
    </header>
  )
}
