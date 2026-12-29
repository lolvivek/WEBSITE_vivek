import clsx from 'clsx'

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
  if (!src) {
    return (
      <div
        className={clsx('flex items-center justify-center bg-[var(--panel-2)] border border-[var(--line)]', className)}
        role="img"
        aria-label={`${alt} (no cover image)`}
      >
        <span className="font-mono-ui text-[10px] text-[var(--muted)]">[ NO COVER ]</span>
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
      decoding="async"
      draggable={false}
    />
  )
}
