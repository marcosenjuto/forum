import { scaleUtc } from 'd3-scale'
import { useMemo, useState, type KeyboardEvent } from 'react'
import { fmtDate } from '@/shared/lib/format'
import type { ElementSize } from '@/shared/lib/hooks'
import { ChartFrame, ChartLiveRegion, ChartTooltip, TooltipTitle, type ChartStateProps } from './ChartFrame'
import { seriesColor } from './seriesColors'

export interface TimelineSpan {
  id: string | number
  start: Date | string
  /** `null` = en curso (se dibuja hasta el final del dominio). */
  end: Date | string | null
  label: string
  sublabel?: string
  color?: string
}

export interface TimelineRow {
  id: string | number
  label: string
  spans: ReadonlyArray<TimelineSpan>
}

export interface TimelineStripProps extends ChartStateProps {
  rows: ReadonlyArray<TimelineRow>
  ariaLabel: string
  /** Dominio temporal; por defecto, del primer inicio al último fin (o hoy). */
  domain?: readonly [Date, Date]
  rowHeight?: number
  className?: string
}

const AXIS_H = 24
const BAR_INSET = 5

const toDate = (value: Date | string) => (value instanceof Date ? value : new Date(value))

interface FlatSpan {
  rowIndex: number
  rowLabel: string
  span: TimelineSpan
  start: Date
  end: Date
  ongoing: boolean
}

interface PlotProps {
  rows: ReadonlyArray<TimelineRow>
  size: ElementSize
  ariaLabel: string
  domain: readonly [Date, Date]
  rowHeight: number
}

function Plot({ rows, size, ariaLabel, domain, rowHeight }: PlotProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const labelW = Math.min(150, Math.max(72, size.width * 0.26))
  const innerW = Math.max(10, size.width - labelW - 8)
  const scale = useMemo(() => scaleUtc().domain(domain).range([0, innerW]), [domain, innerW])

  const flat: FlatSpan[] = useMemo(
    () =>
      rows.flatMap((row, rowIndex) =>
        row.spans.map((span) => ({
          rowIndex,
          rowLabel: row.label,
          span,
          start: toDate(span.start),
          end: span.end === null ? domain[1] : toDate(span.end),
          ongoing: span.end === null,
        })),
      ),
    [rows, domain],
  )

  const years = useMemo(() => {
    const first = domain[0].getUTCFullYear()
    const last = domain[1].getUTCFullYear()
    const step = Math.max(1, Math.ceil((last - first + 1) / Math.max(2, Math.floor(innerW / 48))))
    const out: number[] = []
    for (let year = first; year <= last; year++) {
      if ((year - first) % step === 0 && Date.UTC(year, 0, 1) >= +domain[0]) out.push(year)
    }
    return out
  }, [domain, innerW])

  function handleKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    const last = flat.length - 1
    if (last < 0) return
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') setActiveIndex((i) => Math.min(last, (i ?? -1) + 1))
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') setActiveIndex((i) => Math.max(0, (i ?? last + 1) - 1))
    else if (event.key === 'Escape') setActiveIndex(null)
    else return
    event.preventDefault()
  }

  const active = activeIndex === null ? undefined : flat[activeIndex]
  const describe = (item: FlatSpan) => `${fmtDate(item.start)} – ${item.ongoing ? 'actualidad' : fmtDate(item.end)}`
  let colorIndex = 0
  const fallbackColors = new Map<string, string>()
  const colorFor = (span: TimelineSpan) => {
    if (span.color) return span.color
    const existing = fallbackColors.get(span.label)
    if (existing) return existing
    const color = seriesColor(colorIndex++)
    fallbackColors.set(span.label, color)
    return color
  }

  return (
    <>
      <svg
        width={size.width}
        height={size.height}
        role="img"
        aria-label={`${ariaLabel}. Usá las flechas para recorrer los tramos.`}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onBlur={() => setActiveIndex(null)}
        onPointerLeave={() => setActiveIndex(null)}
        className="block rounded-sm"
      >
        <g transform={`translate(${labelW},0)`}>
          {years.map((year) => {
            const x = scale(new Date(Date.UTC(year, 0, 1)))
            return (
              <g key={year} transform={`translate(${x},0)`}>
                <line y1={AXIS_H - 4} y2={size.height} className="stroke-line" strokeDasharray="2 3" />
                <text y={12} textAnchor="middle" className="num fill-ink-subtle text-[11px]">
                  {year}
                </text>
              </g>
            )
          })}
        </g>
        {rows.map((row, rowIndex) => (
          <text
            key={row.id}
            x={0}
            y={AXIS_H + rowIndex * rowHeight + rowHeight / 2}
            dy="0.32em"
            className="fill-ink-muted text-[12px]"
          >
            {row.label.length > labelW / 6.6 ? `${row.label.slice(0, Math.max(3, Math.floor(labelW / 6.6) - 1))}…` : row.label}
          </text>
        ))}
        <g transform={`translate(${labelW},${AXIS_H})`}>
          {flat.map((item, index) => {
            const x0 = Math.max(0, scale(item.start))
            const x1 = Math.min(innerW, scale(item.end))
            const width = Math.max(2, x1 - x0)
            const y = item.rowIndex * rowHeight + BAR_INSET
            const h = rowHeight - BAR_INSET * 2
            const isActive = activeIndex === index
            const color = colorFor(item.span)
            const text = item.span.label
            const fits = width > text.length * 6.2 + 12
            return (
              <g key={`${item.rowIndex}-${item.span.id}`} onPointerEnter={() => setActiveIndex(index)}>
                <rect
                  x={x0}
                  y={y}
                  width={width}
                  height={h}
                  rx={3}
                  fill={color}
                  opacity={activeIndex !== null && !isActive ? 0.45 : 0.9}
                  className={isActive ? 'stroke-ink' : undefined}
                  strokeWidth={isActive ? 1.5 : 0}
                />
                {fits ? (
                  <text x={x0 + 6} y={y + h / 2} dy="0.32em" pointerEvents="none" className="fill-white text-[11px] font-medium">
                    {text}
                  </text>
                ) : null}
              </g>
            )
          })}
        </g>
      </svg>
      {active ? (
        <ChartTooltip
          x={labelW + (Math.max(0, scale(active.start)) + Math.min(innerW, scale(active.end))) / 2}
          y={AXIS_H + active.rowIndex * rowHeight + BAR_INSET}
          bounds={size}
        >
          <TooltipTitle>{active.span.label}</TooltipTitle>
          <p className="num text-ink-muted">{describe(active)}</p>
          {active.span.sublabel ? <p className="text-ink-muted">{active.span.sublabel}</p> : null}
        </ChartTooltip>
      ) : null}
      <ChartLiveRegion>{active ? `${active.rowLabel}: ${active.span.label}, ${describe(active)}` : ''}</ChartLiveRegion>
    </>
  )
}

/** Tira temporal tipo Gantt: mandatos y pertenencia a bloques a lo largo de los años. */
export function TimelineStrip({ rows, ariaLabel, domain, rowHeight = 30, className, ...state }: TimelineStripProps) {
  const isEmpty = state.empty ?? rows.every((row) => row.spans.length === 0)

  const resolvedDomain = useMemo<readonly [Date, Date]>(() => {
    if (domain) return domain
    const starts = rows.flatMap((row) => row.spans.map((span) => +toDate(span.start)))
    const ends = rows.flatMap((row) => row.spans.map((span) => (span.end === null ? Date.now() : +toDate(span.end))))
    if (starts.length === 0) return [new Date(Date.UTC(2010, 0, 1)), new Date()]
    return [new Date(Math.min(...starts)), new Date(Math.max(...ends))]
  }, [domain, rows])

  return (
    <figure className={className}>
      <ChartFrame height={AXIS_H + Math.max(1, rows.length) * rowHeight} {...state} empty={isEmpty}>
        {(size) => <Plot rows={rows} size={size} ariaLabel={ariaLabel} domain={resolvedDomain} rowHeight={rowHeight} />}
      </ChartFrame>
    </figure>
  )
}
