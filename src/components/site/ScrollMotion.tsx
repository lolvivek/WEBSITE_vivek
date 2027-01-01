'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

/* Scroll-linked section motion with GSAP ScrollTrigger: each .reveal
   section rises and fades in as it enters, staggered by position.
   Content is visible by default in CSS; the hidden start state is
   applied by GSAP only once it has loaded, so no-JS, reduced-motion
   and load-failure visitors never lose content. IntersectionObserver
   remains as the fallback if GSAP cannot load. */
export function ScrollMotion() {
  const pathname = usePathname()
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const els = Array.from(document.querySelectorAll<HTMLElement>('.reveal'))
    if (els.length === 0) return
    let cancelled = false
    let ctx: { revert: () => void } | undefined
    let io: IntersectionObserver | undefined

    ;(async () => {
      try {
        const [{ gsap }, { ScrollTrigger }] = await Promise.all([
          import('gsap'),
          import('gsap/ScrollTrigger'),
        ])
        if (cancelled) return
        gsap.registerPlugin(ScrollTrigger)
        ctx = gsap.context(() => {
          els.forEach((el) => {
            gsap.fromTo(
              el,
              { y: 32, opacity: 0 },
              {
                y: 0,
                opacity: 1,
                duration: 0.8,
                ease: 'power3.out',
                scrollTrigger: { trigger: el, start: 'top 88%', once: true },
              },
            )
          })
        })
      } catch {
        if (cancelled) return
        document.documentElement.classList.add('js-motion')
        io = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.isIntersecting) {
                entry.target.classList.add('in')
                io?.unobserve(entry.target)
              }
            }
          },
          { threshold: 0.08, rootMargin: '0px 0px -6% 0px' },
        )
        els.forEach((el) => io?.observe(el))
      }
    })()

    return () => {
      cancelled = true
      ctx?.revert()
      io?.disconnect()
      document.documentElement.classList.remove('js-motion')
    }
  }, [pathname])
  return null
}
