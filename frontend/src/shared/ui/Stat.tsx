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
  /** `sm`: cifras de una franja compacta (totales arriba de un gráfico). */
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

/**
 * Una cifra con su etiqueta y su contexto. Dentro de una grilla ocupa tres filas compartidas con sus vecinas (subgrid):
 * etiquetas, cifras y contextos quedan cada uno en su línea aunque una etiqueta se parta en dos o falte un contexto.
 */
export function Stat({ label, value, hint, aside, loading = false, size = 'md', className }: StatProps) {
  return (
    <div className={cn('row-span-3 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] grid-rows-subgrid gap-x-3 gap-y-0', className)}>
      <dl className="contents">
        <dt className="col-start-1 self-end text-xs font-medium tracking-wide text-ink-subtle uppercase">{label}</dt>
        <dd className={cn('num col-start-1 font-semibold text-ink', size === 'sm' ? 'mt-0.5 text-xl leading-tight' : size === 'lg' ? 'mt-1 text-3xl' : 'mt-1 text-2xl')}>
          {loading ? <Skeleton className={cn(size === 'sm' ? 'h-6 w-16' : 'w-24', size === 'lg' ? 'h-9' : size === 'md' && 'h-8')} /> : value}
        </dd>
        {hint != null ? (
          <dd className={cn('col-start-1 mt-0.5 text-ink-muted', size === 'sm' ? 'text-xs' : 'min-h-5 text-sm')}>{loading ? <Skeleton className="mt-1 h-3.5 w-32" /> : hint}</dd>
        ) : null}
      </dl>
      {aside != null && !loading ? <div className="col-start-2 row-span-3 row-start-1 self-end pb-1">{aside}</div> : null}
    </div>
  )
}
