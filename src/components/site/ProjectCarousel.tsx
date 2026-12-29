'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import { StatusBadge } from './StatusBadge'
import { CoverImage } from './CoverImage'
import type { PublicProject } from '@/lib/types'

export function ProjectCarousel({ projects }: { projects: PublicProject[] }) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [canLeft, setCanLeft] = useState(false)
  const [canRight, setCanRight] = useState(true)
  const [dragging, setDragging] = useState(false)
  const suppressClick = useRef(false)

  const update = useCallback(() => {
    const el = trackRef.current
    if (!el) return
    setCanLeft(el.scrollLeft > 4)
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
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
    const amount = (card?.offsetWidth ?? 320) + 1
    el.scrollBy({ left: direction * amount, behavior: 'smooth' })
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
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Featured projects"
      className="relative"
    >
      <div className="shell flex items-center justify-between gap-4 py-4">
        <p className="font-mono-ui text-[10px] text-[var(--muted)]">
          DRAG / SWIPE OR USE ARROWS <span className="text-[var(--fg)]">— {String(projects.length).padStart(2, '0')} ITEMS</span>
        </p>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={!canLeft}
            className="btn btn-ghost !px-3 !py-1.5"
            aria-label="Previous project"
          >
            ←
          </button>
          <button
            type="button"
            onClick={() => step(1)}
            disabled={!canRight}
            className="btn btn-ghost !px-3 !py-1.5"
            aria-label="Next project"
          >
            →
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        className={clsx('carousel-track no-scrollbar', dragging && 'dragging')}
        onPointerDown={onPointerDown}
        onDragStart={(e) => e.preventDefault()}
        onClickCapture={(e) => {
          if (suppressClick.current) {
            e.preventDefault()
            e.stopPropagation()
          }
        }}
      >
        {projects.map((project) => {
          const latest = project.downloads[0]?.versions[0]
          return (
            <article key={project.id} className="carousel-card">
              <Link
                href={`/projects/${project.slug}`}
                className="card-cover block relative aspect-[16/10] overflow-hidden border-b border-[var(--line)] bg-[var(--panel-2)]"
                tabIndex={-1}
                aria-hidden
              >
                <CoverImage src={project.cover_url} alt={project.name} />
                <span className="absolute top-0 left-0 bg-[var(--bg)] border-r border-b border-[var(--line)] px-2.5 py-1 font-mono-ui text-[10px]">
                  {project.status === 'released' ? 'PUBLIC' : 'PRE-RELEASE'}
                </span>
              </Link>

              <div className="p-5 flex flex-col flex-1 gap-4">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="macro text-[1.55rem] leading-[0.95]">
                    <Link href={`/projects/${project.slug}`} className="hover:text-[var(--accent)] transition-colors">
                      {project.name}
                    </Link>
                  </h3>
                  <StatusBadge status={project.status} className="mt-1.5 shrink-0" />
                </div>

                <p className="text-sm text-[var(--muted)] leading-relaxed min-h-[3.9rem]">
                  {project.short_description}
                </p>

                <ul className="flex flex-wrap gap-1.5" aria-label="Technology stack">
                  {project.tech_stack.slice(0, 5).map((tech) => (
                    <li
                      key={tech}
                      className="font-mono-ui text-[10px] px-2 py-0.5 border border-[var(--line-strong)] text-[var(--muted)]"
                    >
                      {tech}
                    </li>
                  ))}
                </ul>

                <div className="mt-auto pt-4 border-t border-[var(--line)] flex flex-wrap gap-2">
                  <Link href={`/projects/${project.slug}`} className="btn !py-2 !px-3 flex-1">
                    View details
                  </Link>
                  {latest ? (
                    <a
                      href={`/api/download/${latest.id}`}
                      className="btn btn-accent !py-2 !px-3"
                      title={`Download ${latest.file_name} (${latest.version})`}
                    >
                      ↓ {latest.version}
                    </a>
                  ) : (
                    <span
                      className="btn btn-ghost !py-2 !px-3 btn-disabled"
                      title="No public download available yet"
                      aria-disabled="true"
                    >
                      No build yet
                    </span>
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}
