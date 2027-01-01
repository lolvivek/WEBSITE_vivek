'use client'

import Link from 'next/link'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { categoryLabel } from '@/lib/category'
import type { PublicProject } from '@/lib/types'
import { HeroDepth } from './HeroDepth'
import { StatusBadge } from './StatusBadge'

/* Crew-badge hook: projects as printed ID badges hanging on black
   lanyards. Strap, hook and badge are ONE physical unit: the drawn
   strap ends are clamped inside the metal crimp (public/crew
   strap-loop.svg under metal-hook.svg), the split ring threads the
   badge slot, and sway plus drag rotate the whole unit around the
   strap anchor above the stage, so the badge can never detach from
   its hook. Tap a badge and it expands into a large detail panel.
   Designer methods: tokens, 8pt grid, type scale, 60-30-10 colour
   in globals.css, Three.js dust depth, GSAP entrance and dawn. */

type DragState = {
  id: string
  startX: number
  startY: number
  dx: number
  dy: number
  moved: boolean
  lastT: number
  vel: number
}

type Burst = { key: number; x: number; y: number }

/* Subtle expand burst: twelve short sparks, deterministic angles so
   the effect reads as a small physical pop, never confetti. */
const BURST_SPARKS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2 + (i % 3) * 0.16
  const distance = 44 + (i % 4) * 13
  return {
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance - 10,
    delay: (i % 3) * 18,
  }
})

const VARIANTS = ['orange', 'black', 'grey', 'paper', 'orange', 'black'] as const

/* Hand-hung irregularity: no two badges share a sway period or rest
   tilt, so the row never reads as cloned copies. */
const HANG = [
  { dur: 7.3, amp: 1.5, tilt: -1.1 },
  { dur: 8.6, amp: 1.9, tilt: 0.7 },
  { dur: 6.8, amp: 1.3, tilt: -0.5 },
  { dur: 9.1, amp: 1.7, tilt: 1.3 },
  { dur: 7.9, amp: 1.4, tilt: -0.8 },
  { dur: 8.3, amp: 1.8, tilt: 0.9 },
] as const

/* Skeleton badge face: no project names or text for now, only
   shimmer placeholders where cover, name, role and marks will sit.
   Accessible names stay on the button itself. */
function SkeletonFace({ openPill = false }: { openPill?: boolean }) {
  return (
    <span className="crew-skeleton-face" aria-hidden="true">
      <span className="crew-skel-top">
        <span className="crew-skel crew-skel-mark" />
        <span className="crew-skel crew-skel-mark crew-skel-mark-wide" />
      </span>
      <span className="crew-skel crew-skel-cover" />
      <span className="crew-skel crew-skel-name" />
      <span className="crew-skel crew-skel-role" />
      <span className="crew-skel crew-skel-vertical" />
      <span className="crew-skel-barcode" />
      <span className="crew-skel crew-skel-serial" />
      {openPill ? <span className="crew-skel crew-skel-pill" /> : null}
    </span>
  )
}

export function HeroDeck({
  projects,
  kicker,
  title,
  subtitle,
}: {
  projects: PublicProject[]
  kicker: string
  title: string
  subtitle: string
}) {
  const badges = projects.slice(0, 6)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [paused, setPaused] = useState(false)
  const [burst, setBurst] = useState<Burst | null>(null)
  const [panelLoading, setPanelLoading] = useState(false)
  const [switchDir, setSwitchDir] = useState<1 | -1>(1)
  const dragRef = useRef<DragState | null>(null)
  const swipeRef = useRef<{ x: number; y: number } | null>(null)
  const skeletonTimerRef = useRef<number>(0)
  const springRef = useRef<number>(0)
  const suppressClickRef = useRef<string | null>(null)
  const stageRef = useRef<HTMLElement>(null)
  const ctaRef = useRef<HTMLAnchorElement>(null)
  const expandRef = useRef<HTMLDivElement>(null)
  const lastTriggerRef = useRef<HTMLElement | null>(null)
  const originRectRef = useRef<DOMRect | null>(null)

  useEffect(
    () => () => {
      cancelAnimationFrame(springRef.current)
      window.clearTimeout(skeletonTimerRef.current)
    },
    [],
  )

  const normalizedQuery = query.trim().toLowerCase()
  const matches = normalizedQuery
    ? badges.filter((b) => b.name.toLowerCase().includes(normalizedQuery))
    : badges

  /* GSAP: staggered entrance, ScrollTrigger night-to-dawn scrub with
     badge parallax, magnetic CTA. Lazy-loaded; content is visible by
     default, so no-JS / reduced-motion / load failure loses nothing.
     Transforms land on .crew-badge-pos / copy layers only, never on
     the sway or drag layers, so the hanging unit stays intact. */
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let ctx: { revert: () => void } | undefined
    let removeMagnetic: (() => void) | undefined
    let cancelled = false
    ;(async () => {
      try {
        const [{ gsap }, { ScrollTrigger }] = await Promise.all([
          import('gsap'),
          import('gsap/ScrollTrigger'),
        ])
        if (cancelled) return
        gsap.registerPlugin(ScrollTrigger)
        ctx = gsap.context(() => {
          const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
          tl.from('.crew-kicker', { y: 16, opacity: 0, duration: 0.55 })
            .from('.crew-title-word', { y: 40, opacity: 0, duration: 0.7, stagger: 0.07 }, '-=0.3')
            .from('.crew-lede', { y: 24, opacity: 0, duration: 0.6 }, '-=0.4')
            .from('.crew-copy-actions', { y: 24, opacity: 0, duration: 0.6 }, '-=0.45')
            .from(
              '.crew-badge-pos',
              { y: -44, opacity: 0, duration: 0.8, ease: 'power2.out', stagger: 0.09 },
              '-=0.65',
            )
          gsap.to(stage, {
            '--dawn': 1,
            ease: 'none',
            scrollTrigger: { trigger: stage, start: 'top top', end: 'bottom top', scrub: 0.4 },
          })
          gsap.utils.toArray<HTMLElement>('.crew-badge-pos').forEach((el) => {
            gsap.to(el, {
              yPercent: Number(el.dataset.speed || -12),
              ease: 'none',
              scrollTrigger: { trigger: stage, start: 'top top', end: 'bottom top', scrub: 0.4 },
            })
          })
          gsap.to('.crew-copy', {
            y: -48,
            opacity: 0.45,
            ease: 'none',
            scrollTrigger: { trigger: stage, start: 'top top', end: 'bottom top', scrub: 0.4 },
          })
        }, stage)

        const cta = ctaRef.current
        if (cta && window.matchMedia('(hover: hover)').matches) {
          const xTo = gsap.quickTo(cta, 'x', { duration: 0.35, ease: 'power3.out' })
          const yTo = gsap.quickTo(cta, 'y', { duration: 0.35, ease: 'power3.out' })
          const move = (e: PointerEvent) => {
            const r = cta.getBoundingClientRect()
            xTo(Math.max(-6, Math.min(6, (e.clientX - (r.left + r.width / 2)) * 0.18)))
            yTo(Math.max(-4, Math.min(4, (e.clientY - (r.top + r.height / 2)) * 0.22)))
          }
          const leave = () => {
            xTo(0)
            yTo(0)
          }
          cta.addEventListener('pointermove', move)
          cta.addEventListener('pointerleave', leave)
          removeMagnetic = () => {
            cta.removeEventListener('pointermove', move)
            cta.removeEventListener('pointerleave', leave)
          }
        }
      } catch {
        /* GSAP failed to load: static hook still works. */
      }
    })()
    return () => {
      cancelled = true
      removeMagnetic?.()
      ctx?.revert()
    }
  }, [])

  /* Magnetic badges: the nearest badge leans toward the cursor, its
     neighbours ease away a few pixels, all lerped per frame. The
     magnet layer wraps the whole hanging unit, so strap, hook and
     badge move together and nothing detaches. Hover devices only;
     paused sway and reduced motion switch it off. */
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    let cursor: { x: number; y: number } | null = null
    const state = new Map<HTMLElement, { x: number; y: number; r: number }>()
    const tick = () => {
      const units = [...stage.querySelectorAll<HTMLElement>('.crew-magnet')]
      const centres = units.map((el) => {
        const badge = el.querySelector('.crew-badge')?.getBoundingClientRect()
        return badge
          ? { x: badge.left + badge.width / 2, y: badge.top + badge.height / 2 }
          : { x: 0, y: 0 }
      })
      let nearest = -1
      let nearestDist = Infinity
      if (cursor && stage.dataset.paused !== 'true') {
        centres.forEach((c, i) => {
          const d = Math.hypot(cursor!.x - c.x, cursor!.y - c.y)
          if (d < nearestDist) {
            nearestDist = d
            nearest = i
          }
        })
      }
      let moving = false
      units.forEach((el, i) => {
        const cur = state.get(el) ?? { x: 0, y: 0, r: 0 }
        let tx = 0
        let ty = 0
        let tr = 0
        if (cursor && nearestDist < 300) {
          const dx = cursor.x - centres[i].x
          const dy = cursor.y - centres[i].y
          const dist = Math.max(1, Math.hypot(dx, dy))
          if (i === nearest) {
            const pull = Math.max(0, 1 - dist / 300) * 13
            tx = (dx / dist) * pull
            ty = (dy / dist) * pull * 0.55
            tr = Math.max(-2.4, Math.min(2.4, dx * 0.008))
            el.dataset.magnetic = 'attract'
          } else if (dist < 380) {
            const push = Math.max(0, 1 - dist / 380) * 6
            tx = -(dx / dist) * push
            ty = -(dy / dist) * push * 0.4
            tr = Math.max(-1.2, Math.min(1.2, -dx * 0.004))
            el.dataset.magnetic = 'repel'
          } else {
            delete el.dataset.magnetic
          }
        } else {
          delete el.dataset.magnetic
        }
        cur.x += (tx - cur.x) * 0.085
        cur.y += (ty - cur.y) * 0.085
        cur.r += (tr - cur.r) * 0.085
        if (Math.abs(tx - cur.x) > 0.05 || Math.abs(ty - cur.y) > 0.05) moving = true
        state.set(el, cur)
        el.style.transform = `translate(${cur.x.toFixed(2)}px, ${cur.y.toFixed(2)}px) rotate(${cur.r.toFixed(3)}deg)`
      })
      if (moving || cursor) raf = requestAnimationFrame(tick)
    }
    const onMove = (e: PointerEvent) => {
      cursor = { x: e.clientX, y: e.clientY }
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(tick)
    }
    const onLeave = () => {
      cursor = null
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(tick)
    }
    stage.addEventListener('pointermove', onMove)
    stage.addEventListener('pointerleave', onLeave)
    return () => {
      stage.removeEventListener('pointermove', onMove)
      stage.removeEventListener('pointerleave', onLeave)
      cancelAnimationFrame(raf)
    }
  }, [])

  const closeExpand = useCallback(() => {
    setExpanded(null)
    lastTriggerRef.current?.focus()
  }, [])

  /* Expanded panel: Escape closes, focus lands on Close, page scroll
     locks while open so the panel reads as one focused object. */
  useEffect(() => {
    if (!expanded) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeExpand()
    }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const panel = expandRef.current?.querySelector<HTMLElement>(
      '.crew-expand-panel:not([hidden])',
    )
    /* Origin-aware expand: the panel grows out of the clicked badge
       rect (position and scale), not from screen centre. */
    const origin = originRectRef.current
    if (
      panel &&
      origin &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      const r = panel.getBoundingClientRect()
      const dx = origin.left + origin.width / 2 - (r.left + r.width / 2)
      const dy = origin.top + origin.height / 2 - (r.top + r.height / 2)
      const scale = Math.max(0.18, origin.width / r.width)
      panel.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.4 },
          { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        ],
        { duration: 460, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
      )
    }
    /* Tab pill glide: park the pill behind the active tab. */
    const tab = panel?.querySelector<HTMLElement>('.crew-tab[aria-selected="true"]')
    const pill = panel?.querySelector<HTMLElement>('.crew-tab-pill')
    if (tab && pill) {
      pill.style.width = `${tab.offsetWidth}px`
      pill.style.transform = `translateX(${tab.offsetLeft}px)`
    }
    panel?.querySelector<HTMLElement>('.crew-expand-close')?.focus({ preventScroll: true })
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [expanded, closeExpand])

  const openExpand = (id: string, trigger?: HTMLElement | null) => {
    if (suppressClickRef.current === id) return
    if (trigger) {
      lastTriggerRef.current = trigger
      const card = trigger.closest('.crew-badge') ?? trigger
      originRectRef.current = card.getBoundingClientRect()
    }
    setPanelLoading(false)
    setExpanded(id)
    /* Particle burst on expand: one short pop from the badge centre.
       Skipped under reduced motion. */
    const origin = originRectRef.current
    if (origin && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setBurst({
        key: Date.now(),
        x: origin.left + origin.width / 2,
        y: origin.top + origin.height / 2,
      })
      window.setTimeout(() => setBurst(null), 720)
    }
  }

  /* Panel switch (tab click or swipe): direction-aware slide plus a
     brief skeleton-to-content handoff so the new project reads as
     arriving, not teleporting. Content is local, so the skeleton is
     short (220ms) and skipped under reduced motion. */
  const switchProject = (id: string) => {
    if (id === expanded) return
    const from = badges.findIndex((b) => b.id === expanded)
    const to = badges.findIndex((b) => b.id === id)
    setSwitchDir(to >= from ? 1 : -1)
    setExpanded(id)
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPanelLoading(true)
      window.clearTimeout(skeletonTimerRef.current)
      skeletonTimerRef.current = window.setTimeout(() => setPanelLoading(false), 220)
    }
  }

  const swipeProject = (dir: 1 | -1) => {
    const index = badges.findIndex((b) => b.id === expanded)
    if (index < 0 || badges.length < 2) return
    const next = badges[(index + dir + badges.length) % badges.length]
    switchProject(next.id)
  }

  const setDragTransform = (
    el: HTMLElement,
    angle: number,
    x: number,
    y: number,
    stretch = 0,
  ) => {
    /* Elastic overscroll: pulling down stretches the hanging unit a
       few percent along its strap axis; release overshoots past rest
       and settles, like webbing under load. */
    const scaleY = 1 + Math.max(-0.03, Math.min(0.055, stretch))
    el.style.transform = `translate(${x}px, ${y}px) rotate(${angle}deg) scale(1, ${scaleY})`
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>, id: string) => {
    cancelAnimationFrame(springRef.current)
    dragRef.current = {
      id,
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      dy: 0,
      moved: false,
      lastT: performance.now(),
      vel: 0,
    }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const now = performance.now()
    const dx = e.clientX - drag.startX
    const dy = Math.max(-30, Math.min(90, e.clientY - drag.startY))
    if (Math.abs(dx) + Math.abs(dy) > 7) drag.moved = true
    if (!drag.moved) return
    const dt = Math.max(1, now - drag.lastT)
    drag.vel = ((dx - drag.dx) / dt) * 16
    drag.dx = dx
    drag.dy = dy
    drag.lastT = now
    /* The whole hanging unit swings from its strap anchor: strap,
       hook, ring and badge rotate together, nothing separates. */
    /* Velocity tilt: fast sideways motion leans the unit further,
       like air resistance on a hanging badge. */
    const tilt = Math.max(-9, Math.min(9, drag.vel * 0.55))
    const angle = Math.max(-28, Math.min(28, dx * 0.085 + tilt))
    setDragTransform(e.currentTarget, angle, dx * 0.35, dy * 0.3, dy * 0.0007)
    e.currentTarget.dataset.dragging = 'true'
  }

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null
    const el = e.currentTarget
    delete el.dataset.dragging
    if (!drag.moved) {
      /* A tap, not a tug: expand. Pointer capture on this wrapper
         would steal the button click, so opening happens here;
         keyboard activation arrives as a click with detail 0. */
      openExpand(drag.id, el.querySelector<HTMLElement>('.crew-front'))
      return
    }
    suppressClickRef.current = drag.id
    window.setTimeout(() => {
      if (suppressClickRef.current === drag.id) suppressClickRef.current = null
    }, 250)

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      el.style.transform = ''
      return
    }
    let angle = Math.max(-24, Math.min(24, drag.dx * 0.085))
    let x = drag.dx * 0.35
    let y = drag.dy * 0.3
    let stretch = drag.dy * 0.0007
    let vel = Math.max(-2.2, Math.min(2.2, drag.vel * 0.085))
    let stretchVel = 0
    el.dataset.settling = 'true'
    const step = () => {
      /* Underdamped spring: angle and stretch overshoot past rest
         once or twice before settling (elastic overscroll). */
      vel += -angle * 0.038
      vel *= 0.9
      angle += vel
      stretchVel += -stretch * 0.09
      stretchVel *= 0.82
      stretch += stretchVel
      x *= 0.88
      y *= 0.88
      setDragTransform(el, angle, x, y, stretch)
      if (
        Math.abs(angle) > 0.08 ||
        Math.abs(vel) > 0.02 ||
        Math.abs(stretch) > 0.0015
      ) {
        springRef.current = requestAnimationFrame(step)
      } else {
        delete el.dataset.settling
        el.style.transform = ''
      }
    }
    springRef.current = requestAnimationFrame(step)
  }

  return (
    <section
      className="crew-stage"
      id="top"
      aria-labelledby="hero-h"
      ref={stageRef}
      data-paused={paused}
      data-searching={query.trim().length > 0}
    >
      <HeroDepth />
      <div className="crew-dawn" aria-hidden="true" />
      {/* Connected scroll progress: one line fills with the dawn scrub
          and lights each node as scroll passes it, so progress reads
          as a connected path, not a lone bar. Decorative: the dawn
          itself is the accessible state change. */}
      <div className="crew-progress" aria-hidden="true">
        <span className="crew-progress-track" />
        <span className="crew-progress-fill" />
        {[0, 0.33, 0.66, 1].map((at) => (
          <span
            key={at}
            className="crew-progress-node"
            style={{ '--at': at, top: `${at * 100}%` } as CSSProperties}
          />
        ))}
      </div>
      <p className="crew-kicker">{kicker}</p>
      {badges.length > 0 ? (
        <form
          className="crew-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            if (matches[0]) openExpand(matches[0].id)
          }}
        >
          <label className="sr-only" htmlFor="crew-search-input">
            Search projects
          </label>
          <input
            id="crew-search-input"
            type="search"
            value={query}
            placeholder="Search projects"
            aria-describedby="crew-search-feedback"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('')
            }}
          />
          {/* Real-time search feedback: match count updates per
              keystroke and is announced politely. */}
          <p
            id="crew-search-feedback"
            className="crew-search-feedback"
            role="status"
            aria-live="polite"
            data-visible={normalizedQuery.length > 0}
          >
            {normalizedQuery.length === 0
              ? ''
              : matches.length === 0
                ? 'No badge matches'
                : matches.length === 1
                  ? `1 match: ${matches[0].name}. Press Enter to open it.`
                  : `${matches.length} matches hanging lit`}
          </p>
        </form>
      ) : null}

      <div className="crew-badges" aria-label="Featured projects">
        {badges.length === 0 ? (
          <div className="crew-empty">
            <span className="heading text-xl">No projects published yet</span>
            <span>Badges will hang here once projects are added in the admin dashboard.</span>
            <Link href="/projects" className="crew-cta">
              Browse all projects
            </Link>
          </div>
        ) : (
          badges.map((project, i) => {
            const variant = VARIANTS[i % VARIANTS.length]
            return (
              <div
                key={project.id}
                className={`crew-badge-pos crew-badge-pos-${i + 1}`}
                data-speed={-4 - i * 3}
                data-match={matches.some((b) => b.id === project.id)}
                style={
                  {
                    '--i': i,
                    '--sway-dur': `${HANG[i].dur}s`,
                    '--sway-delay': `${-i * 1.73}s`,
                    '--sway-amp': `${HANG[i].amp}deg`,
                    '--tilt': `${HANG[i].tilt}deg`,
                  } as CSSProperties
                }
              >
                <div className="crew-sway">
                  <div className="crew-magnet">
                  <div
                    className="crew-unit"
                    onPointerDown={(e) => onPointerDown(e, project.id)}
                    onPointerMove={onPointerMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                  >
                    {/* Drawn rig: strap ends clamped in the crimp,
                        swivel and split ring layered over them. The
                        strap asset is 216x1800 so its bands run far
                        beyond the stage top; no tip ever shows. */}
                    <span className="crew-rig" aria-hidden="true">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img className="crew-rig-strap" src="/crew/strap-loop.svg" alt="" width={216} height={1800} />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img className="crew-rig-hook" src="/crew/metal-hook.svg" alt="" width={216} height={360} />
                    </span>
                    <div className={`crew-badge crew-badge-${variant}`}>
                      <button
                        type="button"
                        className="crew-face crew-front"
                        aria-haspopup="dialog"
                        aria-expanded={expanded === project.id}
                        aria-label={`Expand the ${project.name} badge to read about the project`}
                        onClick={(e) => {
                          if (e.detail === 0) openExpand(project.id, e.currentTarget)
                        }}
                      >
                        <SkeletonFace openPill />
                      </button>
                      {/* Slot sits over the ring crossing so the ring
                          reads threaded through the card, not pasted. */}
                      <span className="crew-slot" aria-hidden="true" />
                    </div>
                  </div>
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Animated empty state: an empty hook swings where a badge
          would hang, with one clear way back. */}
      {normalizedQuery.length > 0 && matches.length === 0 ? (
        <div className="crew-search-empty" role="status">
          <span className="crew-search-empty-hook" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/crew/metal-hook.svg" alt="" width={216} height={360} />
          </span>
          <p>
            Nothing hangs under <strong>{query.trim()}</strong>.
          </p>
          <button type="button" className="crew-search-clear" onClick={() => setQuery('')}>
            Clear search
          </button>
        </div>
      ) : null}

      <div className="crew-copy">
        <h1 id="hero-h" className="heading crew-title" aria-label={title}>
          {title.split(' ').map((word, i) => (
            <span key={i} className="crew-title-word" aria-hidden="true">
              {word}
              {i < title.split(' ').length - 1 ? '\u00a0' : ''}
            </span>
          ))}
        </h1>
        <p className="crew-lede">{subtitle}</p>
        <div className="crew-copy-actions">
          <Link href="/projects" className="crew-cta" ref={ctaRef}>
            Browse all projects
          </Link>
          <p className="crew-note">
            {badges.length > 0
              ? 'Pull a badge to swing it. Tap one and it opens up.'
              : 'Projects will appear here once published.'}
          </p>
        </div>
      </div>
      {badges.length > 0 ? (
        <button
          type="button"
          className="crew-pause"
          aria-pressed={paused}
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? 'Resume sway' : 'Pause sway'}
        </button>
      ) : null}

      {/* Expanded badge: one large detail panel per project, rendered
          in the page so links and descriptions exist without JS
          state, shown one at a time over a dimmed stage. */}
      <div
        className="crew-expand"
        ref={expandRef}
        hidden={expanded === null}
        onClick={(e) => {
          if (e.target === e.currentTarget) closeExpand()
        }}
      >
        {burst ? (
          <span
            key={burst.key}
            className="crew-burst"
            aria-hidden="true"
            style={{ left: burst.x, top: burst.y }}
          >
            {BURST_SPARKS.map((spark, i) => (
              <span
                key={i}
                className="crew-burst-spark"
                style={
                  {
                    '--bx': `${spark.x}px`,
                    '--by': `${spark.y}px`,
                    animationDelay: `${spark.delay}ms`,
                  } as CSSProperties
                }
              />
            ))}
          </span>
        ) : null}
        {badges.map((project, i) => {
          const latest = project.downloads[0]?.versions[0]
          const variant = VARIANTS[i % VARIANTS.length]
          const active = expanded === project.id
          return (
            <div
              key={project.id}
              className={`crew-expand-panel crew-badge-${variant}`}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`crew-expand-title-${project.id}`}
              aria-busy={active && panelLoading}
              data-switch-dir={switchDir}
              data-loading={active && panelLoading}
              hidden={!active}
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('button, a, input')) return
                swipeRef.current = { x: e.clientX, y: e.clientY }
              }}
              onPointerUp={(e) => {
                const start = swipeRef.current
                swipeRef.current = null
                if (!start) return
                const dx = e.clientX - start.x
                const dy = e.clientY - start.y
                /* Swipe-to-action: a clear horizontal swipe switches
                   project; vertical motion stays panel scroll. */
                if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                  swipeProject(dx < 0 ? 1 : -1)
                }
              }}
              onPointerCancel={() => {
                swipeRef.current = null
              }}
            >
              <div className="crew-expand-badge" aria-hidden="true">
                <span className="crew-expand-strap" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="crew-expand-hook" src="/crew/metal-hook.svg" alt="" width={216} height={360} />
                <span className="crew-expand-card">
                  <SkeletonFace />
                  <span className="crew-slot" />
                </span>
              </div>
              <div className="crew-expand-body">
                {/* Skeleton-to-content: bars hold the exact text
                    rhythm while the switched project fades in. */}
                <span className="crew-expand-skeleton" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                </span>
                <div className="crew-tabs" role="tablist" aria-label="Switch project">
                  <span className="crew-tab-pill" aria-hidden="true" />
                  {badges.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      role="tab"
                      className="crew-tab"
                      aria-selected={b.id === project.id}
                      tabIndex={active ? 0 : -1}
                      onClick={() => switchProject(b.id)}
                    >
                      {b.name}
                    </button>
                  ))}
                </div>
                <p className="crew-expand-kicker">
                  {categoryLabel(project)}
                  {latest ? ` · v${latest.version}` : ''}
                </p>
                <h2 id={`crew-expand-title-${project.id}`} className="heading crew-expand-title">
                  {project.name}
                </h2>
                <StatusBadge status={project.status} />
                <p className="crew-expand-desc">{project.short_description}</p>
                {project.description && project.description !== project.short_description ? (
                  <p className="crew-expand-desc crew-expand-long">{project.description}</p>
                ) : null}
                <div className="crew-expand-actions">
                  <Link
                    href={`/projects/${project.slug}`}
                    className="crew-open"
                    aria-label={`Open the ${project.name} project page`}
                  >
                    Open project
                  </Link>
                  <button type="button" className="crew-expand-close" onClick={closeExpand}>
                    Close
                  </button>
                </div>
                <p className="crew-swipe-hint">Swipe sideways to switch project</p>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
