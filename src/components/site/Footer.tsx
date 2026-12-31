import Link from 'next/link'
import type { SiteSettings } from '@/lib/types'
import { LogoMark } from './Header'

export function Footer({ settings }: { settings: SiteSettings }) {
  const year = new Date().getFullYear()
  return (
    <footer className="border-t border-[var(--line)] mt-auto">
      <div className="shell py-7 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <LogoMark />
          <div>
            <div className="font-extrabold tracking-[0.14em]">{settings.site_title}</div>
            <p className="text-sm text-[var(--muted)]">{settings.footer_note}</p>
          </div>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5">
          {[
            ['/projects', 'Projects'],
            ['/downloads', 'Downloads'],
            ['/changelog', 'Changelog'],
            ['/about', 'About'],
          ].map(([href, label]) => (
            <Link
              key={href}
              href={href}
              className="inline-flex items-center min-h-11 text-sm font-semibold text-[var(--muted)] hover:text-[var(--accent)] transition-colors"
            >
              {label}
            </Link>
          ))}
          <a
            href="https://github.com/lolvivek"
            rel="noopener"
            className="inline-flex items-center min-h-11 text-sm font-semibold text-[var(--muted)] hover:text-[var(--accent)] transition-colors"
          >
            GitHub
          </a>
        </nav>
        <p className="text-sm text-[var(--muted)] w-full sm:w-auto">
          © {year} {settings.owner_name}. Project statuses are shown as they are.
        </p>
      </div>
    </footer>
  )
}
