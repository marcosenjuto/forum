import { cn } from '@/shared/lib/cn'
import { fmtInt, fmtPct } from '@/shared/lib/format'
import { Skeleton } from '@/shared/ui'
import { Legend, type LegendItem } from './ChartFrame'
import type { StackSegment } from './BarChart'

export interface ShareMarker {
  /** Valor absoluto en la misma unidad que los segmentos (por ejemplo, 129 bancas). */
  value: number
  label: string
}

export interface StackedShareBarProps {
  segments: ReadonlyArray<StackSegment>
  ariaLabel: string
  /** Total de referencia. Por defecto, la suma de los segmentos. */
  total?: number
  /** Líneas de referencia (mayoría, quórum). */
  markers?: ReadonlyArray<ShareMarker>
  size?: 'sm' | 'md' | 'lg'
  showLegend?: boolean
  /** Escribe el valor dentro de los segmentos que tienen lugar. */
  showValues?: boolean
  valueFormat?: (value: number) => string
  loading?: boolean
  className?: string
}

const HEIGHTS = { sm: 'h-2', md: 'h-4', lg: 'h-7' } as const

/** Barra única de composición (resultado de una votación, reparto de bancas). */
export function StackedShareBar({
  segments,
  ariaLabel,
  total,
  markers = [],
  size = 'md',
  showLegend = true,
  showValues = false,
  valueFormat = fmtInt,
  loading = false,
  className,
}: StackedShareBarProps) {
  const sum = segments.reduce((acc, segment) => acc + segment.value, 0)
  const base = total ?? sum

  if (loading) {
    return (
      <div className={cn('flex flex-col gap-2', className)} role="status" aria-label="Cargando">
        <Skeleton className={cn('w-full', HEIGHTS[size])} />
        {showLegend ? <Skeleton className="h-4 w-56 max-w-full" /> : null}
      </div>
    )
  }

  const legend: LegendItem[] = segments.map((segment) => ({
    key: segment.key,
    label: segment.label,
    color: segment.color,
    value: valueFormat(segment.value),
    shape: 'square',
  }))
  const summary = segments.map((s) => `${s.label}: ${valueFormat(s.value)} (${fmtPct(base > 0 ? s.value / base : 0)})`).join('; ')

  return (
    <figure className={cn('flex min-w-0 flex-col gap-2', className)}>
      <div role="img" aria-label={`${ariaLabel}. ${summary}`} className={cn('relative', markers.length > 0 && 'mt-5')}>
        <div className={cn('flex w-full gap-px overflow-hidden rounded-xs bg-surface-2', HEIGHTS[size])}>
          {segments.map((segment) => {
            const ratio = base > 0 ? segment.value / base : 0
            if (ratio <= 0) return null
            return (
              <span
                key={segment.key}
                title={`${segment.label}: ${valueFormat(segment.value)} (${fmtPct(ratio)})`}
                className="flex h-full min-w-px items-center justify-center overflow-hidden transition-[width] duration-300 ease-out"
                style={{ width: `${ratio * 100}%`, backgroundColor: segment.color }}
              >
                {showValues && size === 'lg' && ratio >= 0.08 ? (
                  <span className="num px-1 text-xs font-semibold text-white [text-shadow:0_0_2px_rgb(0_0_0/0.45)]">
                    {valueFormat(segment.value)}
                  </span>
                ) : null}
              </span>
            )
          })}
        </div>
        {markers.map((marker) => {
          const ratio = base > 0 ? Math.min(1, Math.max(0, marker.value / base)) : 0
          return (
            <span key={marker.label} aria-hidden className="absolute -top-1 -bottom-1 w-px bg-ink" style={{ left: `${ratio * 100}%` }}>
              <span
                className={cn(
                  'num absolute -top-4 text-2xs font-medium whitespace-nowrap text-ink-muted',
                  ratio > 0.8 ? 'right-0' : ratio < 0.2 ? 'left-0' : '-translate-x-1/2',
                )}
              >
                {marker.label}
              </span>
            </span>
          )
        })}
      </div>
      {showLegend ? <Legend items={legend} /> : null}
    </figure>
  )
}
