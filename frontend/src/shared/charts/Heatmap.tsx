import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { parseColor, rgbToCss, type Rgb } from '@/shared/lib/color'
import { fmtDecimal } from '@/shared/lib/format'
import { useElementSize } from '@/shared/lib/hooks'
import { useThemeOptional } from '@/shared/theme/theme'
import { ChartFrame, ChartLiveRegion, ChartTooltip, TooltipRow, type ChartStateProps } from './ChartFrame'
import { dataDomain, HEAT_FALLBACK_STOPS, HEAT_STOP_VARS, inkOn, normalize, rampColor } from './heatScale'
import { orderByLabel, orderByMean, seriate, type HeatmapOrder } from './heatmapOrder'

export interface HeatmapItem {
  id: string | number
  label: string
  /** Color de grupo (bloque): se dibuja como marca junto al eje. */
  color?: string
}

export interface HeatmapCell {
  row: HeatmapItem
  col: HeatmapItem
  value: number | null
}

export interface HeatmapProps extends ChartStateProps {
  rows: ReadonlyArray<HeatmapItem>
  /** Si se omite, la matriz es cuadrada y simétrica (filas = columnas). */
  cols?: ReadonlyArray<HeatmapItem>
  /** `values[fila][columna]`, en el orden original de `rows`/`cols`. */
  values: ReadonlyArray<ReadonlyArray<number | null>>
  /** Dominio de la escala. Por defecto, el rango real de los datos (sin la diagonal en matrices simétricas). */
  domain?: readonly [number, number]
  /** Qué significan los extremos de la escala, para la leyenda. */
  scaleLabels?: { low: string; high: string }
  /** `cluster` agrupa elementos afines sobre la diagonal; `label` ordena alfabéticamente. */
  order?: HeatmapOrder
  valueFormat?: (value: number) => string
  ariaLabel: string
  /** Tamaño máximo de celda en px. */
  maxCell?: number
  onSelect?: (cell: HeatmapCell) => void
  className?: string
}

interface Layout {
  cell: number
  labelW: number
  topH: number
  showLabels: boolean
  width: number
  height: number
}

const CHAR_W = 6.2
const STRIP = 8
/** Lado mínimo de celda (px) para escribir el valor adentro. */
const VALUE_MIN_CELL = 28

function computeLayout(width: number, nRows: number, nCols: number, maxLabelChars: number, maxCell: number): Layout {
  if (width <= 0 || nRows === 0 || nCols === 0) return { cell: 0, labelW: 0, topH: 0, showLabels: false, width: 0, height: 320 }
  const wanted = Math.min(180, Math.max(64, maxLabelChars * CHAR_W + 14), width * 0.36)
  let labelW = wanted
  let cell = Math.min(maxCell, Math.floor((width - labelW) / nCols))
  let showLabels = cell >= 12
  if (!showLabels) {
    labelW = STRIP + 2
    cell = Math.min(maxCell, Math.max(1, (width - labelW) / nCols))
  }
  const topH = showLabels ? Math.min(120, wanted) : STRIP + 2
  return { cell, labelW, topH, showLabels, width: labelW + cell * nCols, height: topH + cell * nRows }
}

function truncate(text: string, maxPx: number): string {
  const maxChars = Math.max(3, Math.floor(maxPx / CHAR_W))
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text
}

/**
 * Matriz de calor (bloque×bloque, diputado×diputado). Las celdas se pintan en canvas para escalar a 257×257;
 * ejes, cruz de resaltado y foco van en una capa SVG encima.
 */
export function Heatmap({
  rows,
  cols,
  values,
  domain: domainProp,
  scaleLabels = { low: 'menor', high: 'mayor' },
  order = 'original',
  valueFormat = (value) => fmtDecimal(value, 2),
  ariaLabel,
  maxCell = 40,
  onSelect,
  className,
  ...state
}: HeatmapProps) {
  const columns = cols ?? rows
  const symmetric = cols === undefined
  const [wrapRef, wrapSize] = useElementSize<HTMLDivElement>()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const theme = useThemeOptional()
  const [active, setActive] = useState<{ r: number; c: number } | null>(null)
  const [stops, setStops] = useState<ReadonlyArray<Rgb>>(HEAT_FALLBACK_STOPS)
  const domain = useMemo<readonly [number, number]>(() => domainProp ?? dataDomain(values, symmetric) ?? [0, 1], [domainProp, values, symmetric])

  const { rowOrder, colOrder } = useMemo(() => {
    const identity = (n: number) => Array.from({ length: n }, (_, i) => i)
    if (order === 'label') {
      const r = orderByLabel(rows.map((item) => item.label))
      return { rowOrder: r, colOrder: symmetric ? r : orderByLabel(columns.map((item) => item.label)) }
    }
    if (order === 'cluster') {
      if (symmetric) {
        const r = seriate(values)
        return { rowOrder: r, colOrder: r }
      }
      const byCol = columns.map((_, c) => values.map((row) => row[c] ?? null))
      return { rowOrder: orderByMean(values), colOrder: orderByMean(byCol) }
    }
    return { rowOrder: identity(rows.length), colOrder: identity(columns.length) }
  }, [order, rows, columns, values, symmetric])

  const maxLabelChars = useMemo(() => Math.max(0, ...rows.map((r) => r.label.length), ...columns.map((c) => c.label.length)), [rows, columns])
  const layout = computeLayout(wrapSize.width, rows.length, columns.length, maxLabelChars, maxCell)
  const { cell, labelW, topH, showLabels } = layout
  const isEmpty = state.empty ?? (rows.length === 0 || columns.length === 0)
  const drawable = !state.loading && state.error == null && !isEmpty && cell > 0

  // La rampa se lee de las variables CSS del propio elemento: así respeta el tema aunque se aplique a un subárbol.
  useEffect(() => {
    const element = wrapRef.current
    if (!element) return
    const styles = getComputedStyle(element)
    setStops(HEAT_STOP_VARS.map((name, i) => parseColor(styles.getPropertyValue(name), HEAT_FALLBACK_STOPS[i])))
  }, [wrapRef, theme])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !drawable) return
    const context = canvas.getContext?.('2d')
    if (!context) return
    const styles = getComputedStyle(canvas)
    const missing = parseColor(styles.getPropertyValue('--surface-2'), [243, 241, 236])
    const diagonalFill = parseColor(styles.getPropertyValue('--surface-3'), [233, 230, 223])
    const diagonalLine = parseColor(styles.getPropertyValue('--ink-subtle'), [110, 108, 100])
    const dpr = window.devicePixelRatio || 1
    const w = cell * colOrder.length
    const h = cell * rowOrder.length
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    context.clearRect(0, 0, w, h)
    const gap = cell >= 8 ? 1 : 0
    rowOrder.forEach((ri, r) => {
      colOrder.forEach((ci, c) => {
        const x = c * cell
        const y = r * cell
        const side = cell - gap
        if (symmetric && ri === ci) {
          // Diagonal: un elemento consigo mismo no es un dato. Neutro y rayado, fuera de la escala.
          context.fillStyle = rgbToCss(diagonalFill)
          context.fillRect(x, y, side, side)
          if (cell >= 6) {
            context.save()
            context.beginPath()
            context.rect(x, y, side, side)
            context.clip()
            context.strokeStyle = rgbToCss(diagonalLine)
            context.globalAlpha = 0.55
            context.lineWidth = 1
            const step = Math.max(4, Math.min(7, cell / 4))
            for (let d = -side; d < side; d += step) {
              context.beginPath()
              context.moveTo(x + d, y + side)
              context.lineTo(x + d + side, y)
              context.stroke()
            }
            context.restore()
          }
          return
        }
        const value = values[ri]?.[ci]
        context.fillStyle = value == null ? rgbToCss(missing) : rgbToCss(rampColor(stops, normalize(value, domain)))
        context.fillRect(x, y, side, side)
      })
    })
  }, [drawable, cell, rowOrder, colOrder, values, domain, stops, symmetric])

  function cellAt(position: { r: number; c: number } | null): HeatmapCell | null {
    if (!position) return null
    const row = rows[rowOrder[position.r] ?? -1]
    const col = columns[colOrder[position.c] ?? -1]
    if (!row || !col) return null
    return { row, col, value: values[rowOrder[position.r] ?? -1]?.[colOrder[position.c] ?? -1] ?? null }
  }
  const activeCell = cellAt(active)

  const activeIsDiagonal = symmetric && active !== null && rowOrder[active.r] === colOrder[active.c]

  function cellFromPointer(event: MouseEvent<HTMLCanvasElement>): { r: number; c: number } | null {
    const rect = event.currentTarget.getBoundingClientRect()
    const c = Math.floor((event.clientX - rect.left) / cell)
    const r = Math.floor((event.clientY - rect.top) / cell)
    if (r < 0 || c < 0 || r >= rowOrder.length || c >= colOrder.length) return null
    return { r, c }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const current = active ?? { r: 0, c: 0 }
    const maxR = rowOrder.length - 1
    const maxC = colOrder.length - 1
    let next = current
    if (event.key === 'ArrowRight') next = { r: current.r, c: Math.min(maxC, current.c + (active ? 1 : 0)) }
    else if (event.key === 'ArrowLeft') next = { r: current.r, c: Math.max(0, current.c - 1) }
    else if (event.key === 'ArrowDown') next = { r: Math.min(maxR, current.r + (active ? 1 : 0)), c: current.c }
    else if (event.key === 'ArrowUp') next = { r: Math.max(0, current.r - 1), c: current.c }
    else if (event.key === 'Home') next = { r: current.r, c: 0 }
    else if (event.key === 'End') next = { r: current.r, c: maxC }
    else if (event.key === 'Escape') {
      setActive(null)
      return
    } else if ((event.key === 'Enter' || event.key === ' ') && activeCell && onSelect) {
      event.preventDefault()
      onSelect(activeCell)
      return
    } else return
    event.preventDefault()
    setActive(next)
  }

  const gridW = cell * colOrder.length
  const gridH = cell * rowOrder.length

  return (
    <div ref={wrapRef} className={className}>
      <ChartFrame height={layout.height} {...state} empty={isEmpty}>
        {(size) => (
          <div
            role="group"
            aria-label={`${ariaLabel}. Matriz de ${rows.length} por ${columns.length}. Usá las flechas para recorrer las celdas.`}
            tabIndex={0}
            onKeyDown={handleKeyDown}
            onBlur={() => setActive(null)}
            className="relative rounded-sm"
            style={{ width: layout.width, height: layout.height }}
          >
            <canvas
              ref={canvasRef}
              aria-hidden
              className={onSelect ? 'absolute cursor-pointer' : 'absolute'}
              style={{ left: labelW, top: topH, width: gridW, height: gridH }}
              onPointerMove={(event) => setActive(cellFromPointer(event))}
              onPointerLeave={() => setActive(null)}
              // La celda sale del clic y no de la activa: al tocar una pantalla táctil no hay un movimiento previo que la active.
              onClick={(event) => {
                const clicked = cellAt(cellFromPointer(event))
                if (clicked && onSelect) onSelect(clicked)
              }}
            />
            <svg aria-hidden width={layout.width} height={layout.height} className="pointer-events-none absolute inset-0">
              {rowOrder.map((ri, r) => {
                const item = rows[ri]
                if (!item) return null
                const isActive = active?.r === r
                const y = topH + r * cell
                return (
                  <g key={`row-${item.id}`}>
                    {item.color ? <rect x={labelW - STRIP} y={y} width={STRIP - 3} height={Math.max(1, cell - (cell >= 8 ? 1 : 0))} fill={item.color} /> : null}
                    {showLabels ? (
                      <text
                        x={labelW - STRIP - 4}
                        y={y + cell / 2}
                        dy="0.32em"
                        textAnchor="end"
                        className={isActive ? 'fill-ink text-[11px] font-semibold' : 'fill-ink-muted text-[11px]'}
                      >
                        {truncate(item.label, labelW - STRIP - 8)}
                      </text>
                    ) : null}
                  </g>
                )
              })}
              {colOrder.map((ci, c) => {
                const item = columns[ci]
                if (!item) return null
                const isActive = active?.c === c
                const x = labelW + c * cell
                return (
                  <g key={`col-${item.id}`}>
                    {item.color ? <rect x={x} y={topH - STRIP} width={Math.max(1, cell - (cell >= 8 ? 1 : 0))} height={STRIP - 3} fill={item.color} /> : null}
                    {showLabels ? (
                      <text
                        transform={`translate(${x + cell / 2},${topH - STRIP - 4}) rotate(-90)`}
                        dy="0.32em"
                        textAnchor="start"
                        className={isActive ? 'fill-ink text-[11px] font-semibold' : 'fill-ink-muted text-[11px]'}
                      >
                        {truncate(item.label, topH - STRIP - 8)}
                      </text>
                    ) : null}
                  </g>
                )
              })}
              {cell >= VALUE_MIN_CELL
                ? rowOrder.map((ri, r) =>
                    colOrder.map((ci, c) => {
                      const value = values[ri]?.[ci]
                      if (value == null || (symmetric && ri === ci)) return null
                      return (
                        <text
                          key={`v-${ri}-${ci}`}
                          data-heat-value=""
                          x={labelW + c * cell + (cell - 1) / 2}
                          y={topH + r * cell + (cell - 1) / 2}
                          dy="0.35em"
                          textAnchor="middle"
                          fill={rgbToCss(inkOn(rampColor(stops, normalize(value, domain))))}
                          className="num font-medium"
                          style={{ fontSize: cell >= 36 ? 11 : 10 }}
                        >
                          {valueFormat(value)}
                        </text>
                      )
                    }),
                  )
                : null}
              {active ? (
                <g>
                  <rect x={labelW} y={topH + active.r * cell} width={gridW} height={cell} className="fill-ink" opacity={0.08} />
                  <rect x={labelW + active.c * cell} y={topH} width={cell} height={gridH} className="fill-ink" opacity={0.08} />
                  <rect
                    x={labelW + active.c * cell - 0.5}
                    y={topH + active.r * cell - 0.5}
                    width={Math.max(3, cell)}
                    height={Math.max(3, cell)}
                    fill="none"
                    className="stroke-ink"
                    strokeWidth={1.5}
                  />
                </g>
              ) : null}
            </svg>
            {active && activeCell ? (
              <ChartTooltip x={labelW + (active.c + 0.5) * cell} y={topH + active.r * cell} bounds={size}>
                <TooltipRow color={activeCell.row.color} label={activeCell.row.label} value="" />
                <TooltipRow color={activeCell.col.color} label={activeCell.col.label} value="" />
                <p className="num mt-1 text-sm font-semibold text-ink">{activeIsDiagonal ? 'Mismo elemento' : activeCell.value === null ? 'Sin dato' : valueFormat(activeCell.value)}</p>
              </ChartTooltip>
            ) : null}
            <ChartLiveRegion>
              {activeCell
                ? `${activeCell.row.label} con ${activeCell.col.label}: ${activeCell.value === null ? 'sin dato' : valueFormat(activeCell.value)}`
                : ''}
            </ChartLiveRegion>
          </div>
        )}
      </ChartFrame>
      {drawable ? (
        <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-3 text-xs text-ink-muted" data-heat-legend="">
          <div className="flex flex-col gap-1">
            <div className="flex justify-between gap-4">
              <span>{scaleLabels.low}</span>
              <span className="font-medium text-ink">{scaleLabels.high} →</span>
            </div>
            <span
              aria-hidden
              className="h-3 w-56 max-w-full rounded-xs border border-line"
              style={{ backgroundImage: `linear-gradient(90deg, ${HEAT_STOP_VARS.map((name) => `var(${name})`).join(', ')})` }}
            />
            <div className="num flex justify-between gap-4">
              <span>mín. {valueFormat(domain[0])}</span>
              <span>máx. {valueFormat(domain[1])}</span>
            </div>
          </div>
          {symmetric ? (
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden
                className="size-3 rounded-xs border border-line bg-surface-3"
                style={{ backgroundImage: 'repeating-linear-gradient(135deg, transparent 0 2px, var(--ink-subtle) 2px 3px)' }}
              />
              Diagonal: el mismo elemento (no se compara)
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
