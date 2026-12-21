import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/shared/lib/cn'
import { fmtInt } from '@/shared/lib/format'
import { pageWindow } from './pageWindow'

export interface PaginationProps {
  /** Página actual, base 1. */
  page: number
  pageSize: number
  total: number
  /** Hay más resultados que `total`, pero no se pueden recorrer: se muestra "más de 1.000". */
  totalEsMinimo?: boolean
  onPageChange: (page: number) => void
  className?: string
  /** Nombre del listado para el aria-label ("diputados"). */
  itemsLabel?: string
}

const pageButton =
  'num inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-sm font-medium transition-colors duration-150 ' +
  'disabled:pointer-events-none disabled:opacity-40'

export function Pagination({ page, pageSize, total, totalEsMinimo = false, onPageChange, className, itemsLabel = 'resultados' }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const current = Math.min(Math.max(1, page), totalPages)
  const from = total === 0 ? 0 : (current - 1) * pageSize + 1
  const to = Math.min(total, current * pageSize)

  return (
    <nav
      aria-label={`Paginación de ${itemsLabel}`}
      className={cn('flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2', className)}
    >
      <p className="num text-sm text-ink-muted" aria-live="polite">
        {total === 0 ? `Sin ${itemsLabel}` : `${fmtInt(from)}–${fmtInt(to)} de ${totalEsMinimo ? 'más de ' : ''}${fmtInt(total)} ${itemsLabel}`}
      </p>
      {totalPages > 1 ? (
        <ul className="flex items-center gap-1">
          <li>
            <button
              type="button"
              className={cn(pageButton, 'text-ink-muted hover:bg-surface-2 hover:text-ink')}
              onClick={() => onPageChange(current - 1)}
              disabled={current <= 1}
              aria-label="Página anterior"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
          </li>
          {pageWindow(current, totalPages).map((p, index) =>
            p === null ? (
              <li key={`gap-${index}`} aria-hidden className="hidden w-6 text-center text-ink-subtle sm:block">
                …
              </li>
            ) : (
              <li key={p} className={cn(p !== current && 'hidden sm:block')}>
                <button
                  type="button"
                  onClick={() => onPageChange(p)}
                  aria-label={`Página ${p}`}
                  aria-current={p === current ? 'page' : undefined}
                  className={cn(
                    pageButton,
                    p === current ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:bg-surface-2 hover:text-ink',
                  )}
                >
                  {fmtInt(p)}
                </button>
              </li>
            ),
          )}
          <li>
            <button
              type="button"
              className={cn(pageButton, 'text-ink-muted hover:bg-surface-2 hover:text-ink')}
              onClick={() => onPageChange(current + 1)}
              disabled={current >= totalPages}
              aria-label="Página siguiente"
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </li>
        </ul>
      ) : null}
    </nav>
  )
}
