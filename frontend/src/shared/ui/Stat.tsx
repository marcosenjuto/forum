import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { Skeleton } from './Skeleton'

export interface StatProps {
  label: ReactNode
  value: ReactNode
  /** Contexto de la cifra: período, base de cálculo, comparación. */
  hint?: ReactNode
  /** Elemento visual a la derecha (típicamente un `<Sparkline>`). */
  aside?: ReactNode
  loading?: boolean
  size?: 'md' | 'lg'
  className?: string
}

export function Stat({ label, value, hint, aside, loading = false, size = 'md', className }: StatProps) {
  return (
    <div className={cn('flex min-w-0 items-end justify-between gap-3', className)}>
      <dl className="min-w-0">
        <dt className="truncate text-xs font-medium tracking-wide text-ink-subtle uppercase">{label}</dt>
        <dd className={cn('num mt-1 font-semibold text-ink', size === 'lg' ? 'text-3xl' : 'text-2xl')}>
          {loading ? <Skeleton className={cn('w-24', size === 'lg' ? 'h-9' : 'h-8')} /> : value}
        </dd>
        {hint != null ? (
          <dd className="mt-0.5 min-h-5 text-sm text-ink-muted">{loading ? <Skeleton className="mt-1 h-3.5 w-32" /> : hint}</dd>
        ) : null}
      </dl>
      {aside != null && !loading ? <div className="shrink-0 pb-1">{aside}</div> : null}
    </div>
  )
}
