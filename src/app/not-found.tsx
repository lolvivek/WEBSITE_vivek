import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center">
      <p className="font-mono-ui text-[11px] text-[var(--accent)]">[ ERROR 404 ]</p>
      <h1 className="macro text-[clamp(4rem,18vw,12rem)] mt-4">404</h1>
      <p className="text-[var(--muted)] mt-4 max-w-[40ch]">The page you requested does not exist or is not public.</p>
      <Link href="/" className="btn btn-accent mt-7">← Back to home</Link>
    </div>
  )
}
