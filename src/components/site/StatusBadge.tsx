import { STATUS_LABELS, type ProjectStatus } from '@/lib/types'
import clsx from 'clsx'

export function StatusBadge({ status, className }: { status: ProjectStatus; className?: string }) {
  return (
    <span className={clsx('tag', `status-${status}`, className)}>
      <span className="status-dot" aria-hidden />
      {STATUS_LABELS[status] ?? status}
    </span>
  )
}
