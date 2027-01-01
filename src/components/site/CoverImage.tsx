'use client'

import clsx from 'clsx'
import { useState } from 'react'

export function CoverImage({
  src,
  alt,
  className,
  priority = false,
}: {
  src: string | null
  alt: string
  className?: string
  priority?: boolean
}) {
  const [loaded, setLoaded] = useState(false)
  if (!src) {
    return (
      <div
        className={clsx('flex items-center justify-center bg-[var(--panel-2)] w-full h-full', className)}
        role="img"
        aria-label={`${alt} (no cover image)`}
      >
        <span className="font-mono-ui text-[10px] text-[var(--muted)]">No cover yet</span>
      </div>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      className={clsx('block object-cover w-full h-full bg-[var(--panel-2)]', className)}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      draggable={false}
      data-loaded={loaded}
      onLoad={() => setLoaded(true)}
      ref={(el) => {
        if (el?.complete && el.naturalWidth > 0) setLoaded(true)
      }}
    />
  )
}
