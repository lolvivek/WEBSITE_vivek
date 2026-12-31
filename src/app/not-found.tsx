import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center px-5 py-10">
      <section className="panel text-center max-w-xl w-full !py-14">
        <p className="eyebrow">404</p>
        <h1 className="heading text-[clamp(2rem,6vw,3rem)]">This page does not exist.</h1>
        <p className="text-[var(--muted)] mt-4">
          The link may be old, or the project may have moved. The catalogue has
          everything that is live.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/" className="btn btn-accent">Back to home</Link>
          <Link href="/projects" className="btn">Browse projects</Link>
        </div>
      </section>
    </div>
  )
}
