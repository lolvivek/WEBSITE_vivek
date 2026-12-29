import { STATUS_LABELS, type ProjectStatus } from '@/lib/types'
import clsx from 'clsx'

export function StatusBadge({ status, className }: { status: ProjectStatus; className?: string }) {
  return (
    <span
      className={clsx(
        'font-mono-ui text-[10px] whitespace-nowrap',
        `status-${status}`,
        className,
      )}
    >
      <span className={clsx('status-dot', status === 'released' && 'pulse')} aria-hidden />
      {STATUS_LABELS[status] ?? status}
    </span>
  )
}
