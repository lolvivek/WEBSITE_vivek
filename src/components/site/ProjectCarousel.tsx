'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import clsx from 'clsx'
import { categoryLabel, projectAccentVar } from '@/lib/category'
import { StatusBadge } from './StatusBadge'
import { CoverImage } from './CoverImage'
import type { PublicProject } from '@/lib/types'

export function ProjectCarousel({ projects }: { projects: PublicProject[] }) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [canLeft, setCanLeft] = useState(false)
  const [canRight, setCanRight] = useState(true)
  const [dragging, setDragging] = useState(false)
  const [progress, setProgress] = useState({ width: 100, shift: 0 })
  const suppressClick = useRef(false)

  const update = useCallback(() => {
    const el = trackRef.current
    if (!el) return
    setCanLeft(el.scrollLeft > 4)
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
    const max = el.scrollWidth - el.clientWidth
    const ratio = max > 0 ? el.scrollLeft / max : 0
    const visible = Math.min(1, el.clientWidth / el.scrollWidth)
    setProgress({
      width: visible * 100,
      shift: ratio * (100 / visible - 100),
    })
  }, [])

  useEffect(() => {
    const el = trackRef.current
    if (!el) return
    update()
    el.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      el.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [update, projects.length])

  function step(direction: 1 | -1) {
    const el = trackRef.current
    if (!el) return
    const card = el.querySelector<HTMLElement>('.carousel-card')
    const amount = (card?.offsetWidth ?? 320) + 20
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollBy({ left: direction * amount, behavior: reduced ? 'auto' : 'smooth' })
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== 'mouse' || e.button !== 0) return
    const el = trackRef.current
    if (!el) return
    const startX = e.clientX
    const startScroll = el.scrollLeft
    let moved = false
    suppressClick.current = false
    setDragging(true)

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      if (Math.abs(dx) > 5) moved = true
      el.scrollLeft = startScroll - dx
    }
    const onUp = () => {
      setDragging(false)
      if (moved) {
        suppressClick.current = true
        window.setTimeout(() => { suppressClick.current = false }, 50)
      }
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return (
    <div role="region" aria-roledescription="carousel" aria-label="Featured projects">
      <div className="flex items-center justify-between gap-4 mb-4">
        <p className="text-sm text-[var(--muted)]">
          Slide, drag, or focus the rail and use the arrow keys.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={!canLeft}
            className="btn !px-3.5"
            aria-label="Previous featured project"
          >
            ←
          </button>
          <button
            type="button"
            onClick={() => step(1)}
            disabled={!canRight}
            className="btn !px-3.5"
            aria-label="Next featured project"
          >
            →
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        tabIndex={0}
        role="group"
        aria-label="Featured projects, sliding list"
        className={clsx('carousel-track no-scrollbar', dragging && 'dragging')}
        onPointerDown={onPointerDown}
        onDragStart={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') { e.preventDefault(); step(1) }
          if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1) }
        }}
        onClickCapture={(e) => {
          if (suppressClick.current) {
            e.preventDefault()
            e.stopPropagation()
          }
        }}
      >
        {projects.map((project) => {
          const latest = project.downloads[0]?.versions[0]
          const accent = projectAccentVar(project.slug)
          return (
            <article
              key={project.id}
              className="carousel-card"
              style={{ '--card-accent': accent } as CSSProperties}
            >
              <Link
                href={`/projects/${project.slug}`}
                className="card-cover block relative aspect-[16/8.5] overflow-hidden bg-[var(--panel-2)]"
                tabIndex={-1}
                aria-hidden
              >
                <CoverImage src={project.cover_url} alt={`${project.name} cover art`} />
              </Link>

              <div className="p-5 flex flex-col flex-1 gap-3">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="heading text-[1.45rem]">
                    <Link href={`/projects/${project.slug}`} className="hover:text-[var(--accent)] transition-colors">
                      {project.name}
                    </Link>
                  </h3>
                  <StatusBadge status={project.status} className="mt-1 shrink-0" />
                </div>

                <p className="text-sm text-[var(--muted)] leading-relaxed">
                  {project.short_description}
                </p>

                <div className="flex flex-wrap gap-1.5">
                  <span className="tag" style={{ color: accent, borderColor: accent }}>
                    {categoryLabel(project)}
                  </span>
                  {latest ? <span className="tag">v{latest.version}</span> : null}
                  {project.tech_stack.slice(0, 3).map((tech) => (
                    <span key={tech} className="tag">{tech}</span>
                  ))}
                </div>

                <div className="mt-auto pt-3 flex flex-wrap gap-2">
                  <Link href={`/projects/${project.slug}`} className="btn flex-1">
                    View {project.name}
                  </Link>
                  {latest ? (
                    <a
                      href={`/api/download/${latest.id}`}
                      className="btn btn-accent"
                      title={`Download ${latest.file_name} (${latest.version})`}
                    >
                      Download v{latest.version}
                    </a>
                  ) : (
                    <span
                      className="btn btn-ghost btn-disabled"
                      title="No public download yet"
                      aria-disabled="true"
                    >
                      Coming soon
                    </span>
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>
      <div className="rail-progress" aria-hidden="true">
        <span style={{ width: `${progress.width}%`, transform: `translateX(${progress.shift}%)` }} />
      </div>
    </div>
  )
}
