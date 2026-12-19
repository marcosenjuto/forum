import { bisector, extent } from 'd3-array'
import { scaleLinear, scaleUtc } from 'd3-scale'
import { area as d3Area, curveMonotoneX, line as d3Line } from 'd3-shape'
import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { fmtInt } from '@/shared/lib/format'
import type { ElementSize } from '@/shared/lib/hooks'
import {
  ChartFrame,
  ChartLiveRegion,
  ChartTooltip,
  Legend,
  TooltipRow,
  TooltipTitle,
  type ChartStateProps,
} from './ChartFrame'
import { seriesColor } from './seriesColors'

export interface TimeSeriesPoint {
  x: Date | number
  /** `null` corta la línea (dato faltante), no se interpola. */
  y: number | null
}

export interface TimeSeriesSeries {
  id: string
  label: string
  color?: string
  dashed?: boolean
  points: ReadonlyArray<TimeSeriesPoint>
}

export interface TimeSeriesProps extends ChartStateProps {
  series: ReadonlyArray<TimeSeriesSeries>
  variant?: 'line' | 'area'
  height?: number
  /** Descripción breve para lectores de pantalla: qué se mide y en qué período. */
  ariaLabel: string
  yFormat?: (value: number) => string
  xFormat?: (value: Date | number) => string
  /** Dominio Y fijo (por ejemplo `[0, 1]` para porcentajes). Por defecto, de 0 al máximo. */
  yDomain?: readonly [number, number]
  /** Líneas horizontales de referencia (por ejemplo, el quórum). */
  referenceLines?: ReadonlyArray<{ value: number; label: string }>
  showLegend?: boolean
  className?: string
}

const MARGIN = { top: 12, right: 16, bottom: 26, left: 44 }

const defaultXFormat = (value: Date | number) =>
  value instanceof Date ? value.toLocaleDateString('es-AR', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : String(value)

function tickLabel(tick: Date | number): string {
  if (!(tick instanceof Date)) return String(tick)
  if (tick.getUTCMonth() === 0 && tick.getUTCDate() === 1) return String(tick.getUTCFullYear())
  return tick.toLocaleDateString('es-AR', { month: 'short', year: '2-digit', timeZone: 'UTC' })
}

interface PlotProps extends Required<Pick<TimeSeriesProps, 'variant' | 'ariaLabel' | 'yFormat' | 'xFormat'>> {
  series: ReadonlyArray<TimeSeriesSeries>
  size: ElementSize
  yDomain?: readonly [number, number]
  referenceLines: ReadonlyArray<{ value: number; label: string }>
  highlight: string | null
}

function Plot({ series, size, variant, ariaLabel, yFormat, xFormat, yDomain, referenceLines, highlight }: PlotProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const innerWidth = Math.max(10, size.width - MARGIN.left - MARGIN.right)
  const innerHeight = Math.max(10, size.height - MARGIN.top - MARGIN.bottom)

  const model = useMemo(() => {
    const isTime = series.some((s) => s.points[0]?.x instanceof Date)
    const xs = [...new Set(series.flatMap((s) => s.points.map((p) => +p.x)))].sort((a, b) => a - b)
    const ys = series.flatMap((s) => s.points.map((p) => p.y).filter((y): y is number => y !== null))
    const [xMin, xMax] = extent(xs) as [number, number]
    const yMax = Math.max(...ys, 0)
    const yMin = Math.min(...ys, 0)
    return { isTime, xs, xMin, xMax, yMin, yMax }
  }, [series])

  const xScale = useMemo(() => {
    const domain: [number, number] = model.xMin === model.xMax ? [model.xMin - 1, model.xMax + 1] : [model.xMin, model.xMax]
    return model.isTime
      ? scaleUtc().domain(domain).range([0, innerWidth])
      : scaleLinear().domain(domain).range([0, innerWidth])
  }, [model, innerWidth])

  const yScale = useMemo(() => {
    const domain = yDomain ?? [model.yMin, model.yMax === model.yMin ? model.yMin + 1 : model.yMax]
    const scale = scaleLinear().domain(domain).range([innerHeight, 0])
    return yDomain ? scale : scale.nice(4)
  }, [model, innerHeight, yDomain])

  const xTickCount = Math.max(2, Math.floor(innerWidth / 88))
  const xTicks: Array<Date | number> = model.isTime
    ? (xScale as ReturnType<typeof scaleUtc>).ticks(xTickCount)
    : (xScale as ReturnType<typeof scaleLinear>).ticks(Math.min(xTickCount, model.xs.length)).filter((t) => Number.isInteger(t))
  const yTicks = yScale.ticks(4)

  const px = (x: Date | number): number => xScale(+x)
  const lineGen = d3Line<TimeSeriesPoint>()
    .defined((p) => p.y !== null)
    .x((p) => px(p.x))
    .y((p) => yScale(p.y ?? 0))
    .curve(curveMonotoneX)
  const areaGen = d3Area<TimeSeriesPoint>()
    .defined((p) => p.y !== null)
    .x((p) => px(p.x))
    .y0(yScale(Math.max(0, yScale.domain()[0] ?? 0)))
    .y1((p) => yScale(p.y ?? 0))
    .curve(curveMonotoneX)

  const activeX = activeIndex !== null ? model.xs[activeIndex] : undefined
  const activeRows =
    activeX === undefined
      ? []
      : series.map((s, index) => ({
          id: s.id,
          label: s.label,
          color: s.color ?? seriesColor(index),
          y: s.points.find((p) => +p.x === activeX)?.y ?? null,
        }))
  const activeDate = activeX === undefined ? undefined : model.isTime ? new Date(activeX) : activeX

  function handlePointerMove(event: PointerEvent<SVGRectElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const target = +xScale.invert(event.clientX - rect.left)
    const right = bisector((d: number) => d).left(model.xs, target)
    const left = Math.max(0, right - 1)
    const pick = right >= model.xs.length ? left : Math.abs((model.xs[left] ?? 0) - target) <= Math.abs((model.xs[right] ?? 0) - target) ? left : right
    setActiveIndex(pick)
  }

  function handleKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    const last = model.xs.length - 1
    if (event.key === 'ArrowRight') setActiveIndex((i) => Math.min(last, (i ?? -1) + 1))
    else if (event.key === 'ArrowLeft') setActiveIndex((i) => Math.max(0, (i ?? last + 1) - 1))
    else if (event.key === 'Home') setActiveIndex(0)
    else if (event.key === 'End') setActiveIndex(last)
    else if (event.key === 'Escape') setActiveIndex(null)
    else return
    event.preventDefault()
  }

  const activePx = activeX === undefined ? 0 : px(activeX)
  const firstActiveY = activeRows.find((row) => row.y !== null)?.y ?? null

  return (
    <>
      <svg
        width={size.width}
        height={size.height}
        role="img"
        aria-label={`${ariaLabel}. Usá las flechas izquierda y derecha para recorrer los valores.`}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onBlur={() => setActiveIndex(null)}
        className="block rounded-sm"
      >
        <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
          {yTicks.map((tick) => (
            <g key={tick} transform={`translate(0,${yScale(tick)})`}>
              <line x1={0} x2={innerWidth} className="stroke-line" strokeDasharray={tick === 0 ? undefined : '2 3'} />
              <text x={-8} dy="0.32em" textAnchor="end" className="num fill-ink-subtle text-[11px]">
                {yFormat(tick)}
              </text>
            </g>
          ))}
          {xTicks.map((tick) => (
            <text
              key={+tick}
              x={px(tick)}
              y={innerHeight + 18}
              textAnchor="middle"
              className="num fill-ink-subtle text-[11px]"
            >
              {tickLabel(tick)}
            </text>
          ))}
          <line x1={0} x2={innerWidth} y1={innerHeight} y2={innerHeight} className="stroke-line-strong" />

          {referenceLines.map((ref) => (
            <g key={ref.label} transform={`translate(0,${yScale(ref.value)})`}>
              <line x1={0} x2={innerWidth} className="stroke-ink-muted" strokeDasharray="5 4" />
              <text x={innerWidth} y={-5} textAnchor="end" className="num fill-ink-muted text-[11px] font-medium">
                {ref.label}
              </text>
            </g>
          ))}

          {series.map((s, index) => {
            const color = s.color ?? seriesColor(index)
            const dimmed = highlight !== null && highlight !== s.id
            return (
              <g key={s.id} opacity={dimmed ? 0.2 : 1} className="transition-opacity duration-150">
                {variant === 'area' ? <path d={areaGen(s.points as TimeSeriesPoint[]) ?? undefined} fill={color} opacity={0.14} /> : null}
                <path
                  d={lineGen(s.points as TimeSeriesPoint[]) ?? undefined}
                  fill="none"
                  stroke={color}
                  strokeWidth={1.75}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  strokeDasharray={s.dashed ? '5 4' : undefined}
                />
              </g>
            )
          })}

          {activeX !== undefined ? (
            <g pointerEvents="none">
              <line x1={activePx} x2={activePx} y1={0} y2={innerHeight} className="stroke-ink-subtle" strokeWidth={1} />
              {activeRows.map((row) =>
                row.y === null ? null : (
                  <circle key={row.id} cx={activePx} cy={yScale(row.y)} r={3.5} fill={row.color} className="stroke-surface" strokeWidth={1.5} />
                ),
              )}
            </g>
          ) : null}

          <rect
            width={innerWidth}
            height={innerHeight}
            fill="transparent"
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setActiveIndex(null)}
          />
        </g>
      </svg>

      {activeDate !== undefined ? (
        <ChartTooltip
          x={MARGIN.left + activePx}
          y={MARGIN.top + (firstActiveY === null ? 0 : Math.min(...activeRows.filter((r) => r.y !== null).map((r) => yScale(r.y ?? 0))))}
          bounds={size}
        >
          <TooltipTitle>{xFormat(activeDate)}</TooltipTitle>
          {activeRows.map((row) => (
            <TooltipRow key={row.id} color={row.color} label={row.label} value={row.y === null ? '—' : yFormat(row.y)} />
          ))}
        </ChartTooltip>
      ) : null}
      <ChartLiveRegion>
        {activeDate !== undefined
          ? `${xFormat(activeDate)}: ${activeRows.map((row) => `${row.label} ${row.y === null ? 'sin dato' : yFormat(row.y)}`).join(', ')}`
          : ''}
      </ChartLiveRegion>
    </>
  )
}

/** Serie temporal de líneas o áreas, con varias series, tooltip compartido y navegación por teclado. */
export function TimeSeries({
  series,
  variant = 'line',
  height = 260,
  ariaLabel,
  yFormat = fmtInt,
  xFormat = defaultXFormat,
  yDomain,
  referenceLines = [],
  showLegend,
  className,
  ...state
}: TimeSeriesProps) {
  const [highlight, setHighlight] = useState<string | null>(null)
  const isEmpty = state.empty ?? series.every((s) => s.points.every((p) => p.y === null))
  const legendVisible = showLegend ?? series.length > 1

  return (
    <figure className={className}>
      {legendVisible && !state.loading && !isEmpty ? (
        <Legend
          className="mb-3"
          activeKey={highlight}
          onHighlight={setHighlight}
          items={series.map((s, index) => ({ key: s.id, label: s.label, color: s.color ?? seriesColor(index), shape: 'line' }))}
        />
      ) : null}
      <ChartFrame height={height} {...state} empty={isEmpty}>
        {(size) => (
          <Plot
            series={series}
            size={size}
            variant={variant}
            ariaLabel={ariaLabel}
            yFormat={yFormat}
            xFormat={xFormat}
            yDomain={yDomain}
            referenceLines={referenceLines}
            highlight={highlight}
          />
        )}
      </ChartFrame>
    </figure>
  )
}
