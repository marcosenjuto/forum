import { cn } from '@/shared/lib/cn'

export interface SparklineProps {
  values: ReadonlyArray<number | null>
  /** Resumen accesible ("Asistencia mensual, de 82% a 91%"). */
  ariaLabel: string
  width?: number
  height?: number
  color?: string
  /** Relleno suave bajo la línea. */
  filled?: boolean
  /** Dominio fijo; por defecto, mínimo y máximo de los datos. */
  domain?: readonly [number, number]
  className?: string
}

/** Minigráfico de tendencia para tarjetas y celdas de tabla. Tamaño fijo: no necesita medir el contenedor. */
export function Sparkline({ values, ariaLabel, width = 96, height = 28, color = 'var(--accent)', filled = true, domain, className }: SparklineProps) {
  const defined = values.filter((v): v is number => v !== null)
  if (defined.length < 2) {
    return (
      <span role="img" aria-label={`${ariaLabel}: sin datos suficientes`} className={cn('inline-flex shrink-0 items-center', className)} style={{ width, height }}>
        <span aria-hidden className="block h-px w-full bg-line-strong" />
      </span>
    )
  }

  const pad = 3
  const min = domain?.[0] ?? Math.min(...defined)
  const max = domain?.[1] ?? Math.max(...defined)
  const span = max - min || 1
  const step = (width - pad * 2) / Math.max(1, values.length - 1)
  const px = (index: number) => pad + index * step
  const py = (value: number) => pad + (1 - (value - min) / span) * (height - pad * 2)

  // Segmentos continuos: un `null` corta la línea.
  const segments: Array<Array<[number, number]>> = []
  let current: Array<[number, number]> = []
  values.forEach((value, index) => {
    if (value === null) {
      if (current.length > 0) segments.push(current)
      current = []
    } else {
      current.push([px(index), py(value)])
    }
  })
  if (current.length > 0) segments.push(current)

  const toPath = (points: Array<[number, number]>) => points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join('')
  const lastSegment = segments[segments.length - 1]
  const lastPoint = lastSegment?.[lastSegment.length - 1]

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel} className={cn('block shrink-0', className)}>
      {filled
        ? segments.map((points, i) => {
            const first = points[0]
            const last = points[points.length - 1]
            if (!first || !last || points.length < 2) return null
            return (
              <path key={`fill-${i}`} d={`${toPath(points)}L${last[0].toFixed(1)},${height - pad}L${first[0].toFixed(1)},${height - pad}Z`} fill={color} opacity={0.12} />
            )
          })
        : null}
      {segments.map((points, i) => (
        <path key={`line-${i}`} d={toPath(points)} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {lastPoint ? <circle cx={lastPoint[0]} cy={lastPoint[1]} r={2.25} fill={color} /> : null}
    </svg>
  )
}
