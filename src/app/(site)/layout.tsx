import { Header } from '@/components/site/Header'
import { Footer } from '@/components/site/Footer'
import { ScrollMotion } from '@/components/site/ScrollMotion'
import { getSettings } from '@/lib/settings'
import { DEFAULT_SETTINGS } from '@/lib/types'

export const dynamic = 'force-dynamic'

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  let settings = DEFAULT_SETTINGS
  try {
    settings = await getSettings()
  } catch (err) {
    console.error('[site] could not load settings:', err instanceof Error ? err.message : err)
  }
  return (
    <div className="min-h-screen flex flex-col">
      <Header settings={settings} />
      <ScrollMotion />
      <main className="flex-1">{children}</main>
      <Footer settings={settings} />
    </div>
  )
}
