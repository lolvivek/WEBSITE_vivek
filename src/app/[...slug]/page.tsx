import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { adminPath } from '@/lib/env'
import { countAdmins, getSession } from '@/lib/auth'
import { LoginForm } from '@/components/admin/LoginForm'
import { SetupForm } from '@/components/admin/SetupForm'
import { EnrollForm } from '@/components/admin/EnrollForm'
import { AdminApp } from '@/components/admin/AdminApp'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Control',
  robots: { index: false, follow: false, nocache: true },
}

// Hidden admin entry. The path segment is configured with ADMIN_PATH and is
// not linked from the public site. Real protection is server-side auth.
export default async function AdminCatchAll({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params
  const secret = adminPath()
  if (!secret || slug[0] !== secret || slug.length > 2) notFound()
  const section = slug[1]

  let adminExists = false
  try {
    adminExists = (await countAdmins()) > 0
  } catch (err) {
    console.error('[admin] database unavailable:', err instanceof Error ? err.message : err)
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <p className="font-mono-ui text-[11px] text-[var(--accent)]">[ DATABASE UNAVAILABLE ] Try again shortly.</p>
      </div>
    )
  }

  if (!adminExists) {
    if (section === 'setup') return <SetupForm />
    redirect(`/${secret}/setup`)
  }
  if (section === 'setup') redirect(`/${secret}`)
  if (section) notFound()

  const auth = await getSession()
  if (!auth) return <LoginForm />
  if (!auth.admin.totp_enabled) return <EnrollForm />
  return <AdminApp admin={auth.admin} secret={secret} />
}
