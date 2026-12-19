import { useCallback, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { useElementSize, type ElementSize } from '@/shared/lib/hooks'
import { EmptyState, ErrorState } from '@/shared/ui'

export interface ChartStateProps {
  loading?: boolean
  /** Fuerza el estado vacío; por defecto cada gráfico lo deduce de sus datos. */
  empty?: boolean
  emptyTitle?: ReactNode
  emptyDescription?: ReactNode
  error?: unknown
  onRetry?: () => void
}

export interface ChartFrameProps extends ChartStateProps {
  /** Alto fijo en px. Alternativa: `aspect` (ancho/alto), que reserva el espacio por CSS y evita saltos de layout. */
  height?: number
  aspect?: number
  maxHeight?: number
  className?: string
  children: (size: ElementSize) => ReactNode
}

/**
 * Contenedor común de los gráficos: mide el ancho disponible con ResizeObserver,
 * reserva el alto desde el primer render y resuelve los estados de carga, vacío y error.
 */
export function ChartFrame({
  height,
  aspect,
  maxHeight,
  className,
  children,
  loading = false,
  empty = false,
  emptyTitle = 'Sin datos para mostrar',
  emptyDescription = 'No hay datos para los filtros elegidos.',
  error,
  onRetry,
}: ChartFrameProps) {
  const [ref, size] = useElementSize<HTMLDivElement>()
  const style: CSSProperties = height !== undefined ? { height } : { aspectRatio: String(aspect ?? 2), maxHeight }

  let content: ReactNode = null
  if (loading) {
    content = <div className="skeleton absolute inset-0 rounded-md" role="status" aria-label="Cargando gráfico" />
  } else if (error != null) {
    content = <ErrorState compact error={error} onRetry={onRetry} className="absolute inset-0" />
  } else if (empty) {
    content = <EmptyState compact title={emptyTitle} description={emptyDescription} className="absolute inset-0" />
  } else if (size.width > 0 && size.height > 0) {
    content = children(size)
  }

  return (
    <div ref={ref} className={cn('relative w-full min-w-0', className)} style={style}>
      {content}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Tooltip                                                             */
/* ------------------------------------------------------------------ */

export interface TooltipState<T> {
  /** Posición en px relativa al contenedor del gráfico. */
  x: number
  y: number
  data: T
}

// oxlint-disable-next-line react/only-export-components -- hook acoplado a <ChartTooltip>
export function useChartTooltip<T>() {
  const [tooltip, setTooltip] = useState<TooltipState<T> | null>(null)
  const show = useCallback((x: number, y: number, data: T) => setTooltip({ x, y, data }), [])
  const hide = useCallback(() => setTooltip(null), [])
  return { tooltip, show, hide }
}

export interface ChartTooltipProps {
  x: number
  y: number
  /** Tamaño del contenedor, para no salirse por los bordes. */
  bounds: ElementSize
  children: ReactNode
}

const TOOLTIP_HALF = 110

/** Tooltip posicionado dentro del gráfico. Es decorativo para el puntero: el mismo contenido se anuncia vía `ChartLiveRegion`. */
export function ChartTooltip({ x, y, bounds, children }: ChartTooltipProps) {
  const half = Math.min(TOOLTIP_HALF, bounds.width / 2)
  const left = Math.min(Math.max(x, half), Math.max(half, bounds.width - half))
  const below = y < 96
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute z-20 w-max max-w-[220px] rounded-md border border-line bg-surface px-2.5 py-2 text-xs text-ink shadow-md"
      style={{
        left,
        top: below ? y + 14 : y - 12,
        transform: below ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
      }}
    >
      {children}
    </div>
  )
}

export function TooltipTitle({ children }: { children: ReactNode }) {
  return <p className="mb-1 font-semibold text-ink">{children}</p>
}

export function TooltipRow({ color, label, value }: { color?: string; label: ReactNode; value: ReactNode }) {
  return (
    <p className="flex items-center justify-between gap-4">
      <span className="flex min-w-0 items-center gap-1.5 text-ink-muted">
        {color ? <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} /> : null}
        <span className="truncate">{label}</span>
      </span>
      <span className="num font-medium text-ink">{value}</span>
    </p>
  )
}

/** Región viva: anuncia a lectores de pantalla el dato activo al navegar con teclado. */
export function ChartLiveRegion({ children }: { children: ReactNode }) {
  return (
    <p className="sr-only" aria-live="polite" aria-atomic="true">
      {children}
    </p>
  )
}

/* ------------------------------------------------------------------ */
/* Leyenda                                                             */
/* ------------------------------------------------------------------ */

export interface LegendItem {
  key: string
  label: ReactNode
  color: string
  /** Cifra asociada (bancas, votos…). */
  value?: ReactNode
  shape?: 'dot' | 'square' | 'line'
}

export interface LegendProps {
  items: ReadonlyArray<LegendItem>
  /** Resalta una serie al pasar el puntero o enfocar. */
  onHighlight?: (key: string | null) => void
  activeKey?: string | null
  className?: string
}

export function Legend({ items, onHighlight, activeKey, className }: LegendProps) {
  if (items.length === 0) return null
  return (
    <ul className={cn('flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-muted', className)}>
      {items.map((item) => {
        const dimmed = activeKey != null && activeKey !== item.key
        const swatch = (
          <span
            aria-hidden
            className={cn(
              'shrink-0',
              item.shape === 'line' ? 'h-0.5 w-3.5' : 'size-2.5',
              item.shape === 'square' ? 'rounded-xs' : 'rounded-full',
            )}
            style={{ backgroundColor: item.color }}
          />
        )
        const body = (
          <>
            {swatch}
            <span className="truncate">{item.label}</span>
            {item.value != null ? <span className="num font-medium text-ink">{item.value}</span> : null}
          </>
        )
        return (
          <li key={item.key} className={cn('min-w-0 transition-opacity duration-150', dimmed && 'opacity-40')}>
            {onHighlight ? (
              <button
                type="button"
                className="inline-flex max-w-full items-center gap-1.5 rounded-sm hover:text-ink"
                onPointerEnter={() => onHighlight(item.key)}
                onPointerLeave={() => onHighlight(null)}
                onFocus={() => onHighlight(item.key)}
                onBlur={() => onHighlight(null)}
              >
                {body}
              </button>
            ) : (
              <span className="inline-flex max-w-full items-center gap-1.5">{body}</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

