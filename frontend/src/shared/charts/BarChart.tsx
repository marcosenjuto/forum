import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/shared/lib/cn'
import { fmtInt, fmtPct } from '@/shared/lib/format'
import { EmptyState, ErrorState, Skeleton } from '@/shared/ui'
import { Legend, type ChartStateProps, type LegendItem } from './ChartFrame'

/* ------------------------------------------------------------------ */
/* Barras horizontales rankeadas                                       */
/* ------------------------------------------------------------------ */

export interface RankedBarDatum {
  id: string | number
  label: string
  value: number
  color?: string
  /** Texto secundario bajo la etiqueta (bloque, distrito). */
  sublabel?: ReactNode
  /** Si se pasa, la etiqueta es un enlace. */
  to?: string
}

export interface RankedBarsProps extends ChartStateProps {
  data: ReadonlyArray<RankedBarDatum>
  /** Título accesible de la lista. */
  ariaLabel: string
  valueFormat?: (value: number) => string
  /** Valor que corresponde al 100% del ancho. Por defecto, el máximo de los datos. */
  max?: number
  /** Muestra la posición (1, 2, 3…). */
  ranked?: boolean
  skeletonRows?: number
  className?: string
}

const BAR_SKELETON_WIDTHS = ['w-11/12', 'w-4/5', 'w-3/4', 'w-3/5', 'w-1/2', 'w-2/5', 'w-1/3', 'w-1/4']

/**
 * Ranking horizontal. Es HTML (lista ordenada), no SVG: el texto se ajusta solo, es legible a 360px
 * y un lector de pantalla lo recorre como lista con su valor.
 */
export function RankedBars({
  data,
  ariaLabel,
  valueFormat = fmtInt,
  max,
  ranked = false,
  skeletonRows = 6,
  className,
  loading = false,
  empty,
  emptyTitle,
  emptyDescription,
  error,
  onRetry,
}: RankedBarsProps) {
  if (loading) {
    return (
      <div className={cn('flex flex-col gap-3', className)} role="status" aria-label="Cargando ranking">
        {Array.from({ length: skeletonRows }, (_, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-32" />
            <Skeleton className={cn('h-2', BAR_SKELETON_WIDTHS[i % BAR_SKELETON_WIDTHS.length])} />
          </div>
        ))}
      </div>
    )
  }
  if (error != null) return <ErrorState compact error={error} onRetry={onRetry} className={className} />
  if (empty ?? data.length === 0) return <EmptyState compact title={emptyTitle} description={emptyDescription} className={className} />

  const top = max ?? Math.max(...data.map((d) => d.value), 0)

  return (
    <ol aria-label={ariaLabel} className={cn('flex flex-col gap-2.5', className)}>
      {data.map((datum, index) => {
        const ratio = top > 0 ? Math.max(0, Math.min(1, datum.value / top)) : 0
        return (
          <li key={datum.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1">
            <span className="flex min-w-0 items-baseline gap-2 text-sm">
              {ranked ? <span className="num w-5 shrink-0 text-right text-xs text-ink-subtle">{index + 1}</span> : null}
              {datum.to ? (
                <Link to={datum.to} className="truncate rounded-sm font-medium text-ink hover:underline">
                  {datum.label}
                </Link>
              ) : (
                <span className="truncate font-medium text-ink">{datum.label}</span>
              )}
              {datum.sublabel != null ? <span className="hidden min-w-0 truncate text-xs text-ink-subtle sm:inline">{datum.sublabel}</span> : null}
            </span>
            <span className="num text-sm font-semibold text-ink">{valueFormat(datum.value)}</span>
            <span aria-hidden className={cn('col-span-2 h-2 overflow-hidden rounded-xs bg-surface-2', ranked && 'ml-7')}>
              <span
                className="block h-full rounded-xs transition-[width] duration-300 ease-out"
                style={{ width: `${ratio * 100}%`, backgroundColor: datum.color ?? 'var(--accent)' }}
              />
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/* ------------------------------------------------------------------ */
/* Barras apiladas (desglose de votos por fila)                        */
/* ------------------------------------------------------------------ */

export interface StackSegment {
  key: string
  label: string
  value: number
  color: string
}

export interface StackedBarRow {
  id: string | number
  label: string
  to?: string
  /** Marca de color junto a la etiqueta (color del bloque). */
  color?: string
  segments: ReadonlyArray<StackSegment>
}

export interface StackedBarsProps extends ChartStateProps {
  rows: ReadonlyArray<StackedBarRow>
  ariaLabel: string
  /** `share`: cada fila ocupa el 100% (composición). `absolute`: el ancho es proporcional al total de la fila más grande. */
  mode?: 'share' | 'absolute'
  valueFormat?: (value: number) => string
  showLegend?: boolean
  skeletonRows?: number
  className?: string
}

export function StackedBars({
  rows,
  ariaLabel,
  mode = 'share',
  valueFormat = fmtInt,
  showLegend = true,
  skeletonRows = 6,
  className,
  loading = false,
  empty,
  emptyTitle,
  emptyDescription,
  error,
  onRetry,
}: StackedBarsProps) {
  if (loading) {
    return (
      <div className={cn('flex flex-col gap-3', className)} role="status" aria-label="Cargando gráfico">
        {Array.from({ length: skeletonRows }, (_, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-full" />
          </div>
        ))}
      </div>
    )
  }
  if (error != null) return <ErrorState compact error={error} onRetry={onRetry} className={className} />
  if (empty ?? rows.length === 0) return <EmptyState compact title={emptyTitle} description={emptyDescription} className={className} />

  const totals = rows.map((row) => row.segments.reduce((sum, s) => sum + s.value, 0))
  const maxTotal = Math.max(...totals, 0)
  const legendItems: LegendItem[] = []
  for (const row of rows) {
    for (const segment of row.segments) {
      if (!legendItems.some((item) => item.key === segment.key)) {
        legendItems.push({ key: segment.key, label: segment.label, color: segment.color, shape: 'square' })
      }
    }
  }

  return (
    <figure className={className}>
      {showLegend ? <Legend items={legendItems} className="mb-3" /> : null}
      <ul aria-label={ariaLabel} className="flex flex-col gap-2">
        {rows.map((row, rowIndex) => {
          const total = totals[rowIndex] ?? 0
          const widthRatio = mode === 'share' ? 1 : maxTotal > 0 ? total / maxTotal : 0
          const summary = row.segments.map((s) => `${s.label} ${valueFormat(s.value)}`).join(', ')
          return (
            <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_3rem]">
              <span className="flex min-w-0 items-center gap-1.5 text-sm">
                {row.color ? <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: row.color }} /> : null}
                {row.to ? (
                  <Link to={row.to} className="truncate rounded-sm text-ink hover:underline">
                    {row.label}
                  </Link>
                ) : (
                  <span className="truncate text-ink">{row.label}</span>
                )}
              </span>
              <span className="num text-right text-sm font-medium text-ink sm:order-last">{valueFormat(total)}</span>
              <span className="col-span-2 block h-4 sm:col-span-1">
                <span className="sr-only">{summary}</span>
                <span aria-hidden className="flex h-full gap-px overflow-hidden rounded-xs" style={{ width: `${Math.max(widthRatio * 100, total > 0 ? 1 : 0)}%` }}>
                  {row.segments.map((segment) =>
                    segment.value > 0 ? (
                      <span
                        key={segment.key}
                        title={`${segment.label}: ${valueFormat(segment.value)} (${fmtPct(total > 0 ? segment.value / total : 0)})`}
                        className="h-full min-w-px transition-[flex-grow] duration-300 ease-out"
                        style={{ flexGrow: segment.value, flexBasis: 0, backgroundColor: segment.color }}
                      />
                    ) : null,
                  )}
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </figure>
  )
}
