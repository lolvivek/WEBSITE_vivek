import Link from 'next/link'
import type { SiteSettings } from '@/lib/types'

export function Footer({ settings }: { settings: SiteSettings }) {
  const year = new Date().getFullYear()
  return (
    <footer className="border-t-2 border-[var(--fg)] mt-auto">
      <div className="shell py-8 grid gap-6 md:grid-cols-[1fr_auto_auto] items-start">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="inline-block w-3 h-3 bg-[var(--accent)]" aria-hidden />
            <span className="macro text-[1.05rem] tracking-[-0.02em]">{settings.site_title}</span>
          </div>
          <p className="text-sm text-[var(--muted)] mt-2 max-w-sm">{settings.footer_note}</p>
        </div>
        <div className="font-mono-ui text-[10px] text-[var(--muted)] leading-6">
          <div>© {year} {settings.owner_name}</div>
          <div>ALL PROJECT STATUSES SHOWN AS-IS</div>
        </div>
        <div className="flex flex-col gap-1.5 font-mono-ui text-[10px]">
          <Link href="/#projects" className="text-[var(--muted)] hover:text-[var(--fg)]">[ PROJECTS ]</Link>
          <Link href="/downloads" className="text-[var(--muted)] hover:text-[var(--fg)]">[ DOWNLOADS ]</Link>
          <Link href="/#contact" className="text-[var(--muted)] hover:text-[var(--fg)]">[ CONTACT ]</Link>
        </div>
      </div>
    </footer>
  )
}
