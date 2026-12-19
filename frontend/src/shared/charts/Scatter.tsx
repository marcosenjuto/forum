import { Maximize, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { ElementSize } from '@/shared/lib/hooks'
import { IconButton } from '@/shared/ui'
import { ChartFrame, ChartLiveRegion, ChartTooltip, Legend, TooltipTitle, type ChartStateProps, type LegendItem } from './ChartFrame'
import { placeLabels } from './labelLayout'

export type ScatterId = string | number

export interface ScatterPoint {
  id: ScatterId
  x: number
  y: number
  label: string
  sublabel?: string
  color: string
  /** Clave de leyenda (bloque). */
  group?: string
}

export interface ScatterProps extends ChartStateProps {
  points: ReadonlyArray<ScatterPoint>
  ariaLabel: string
  /** Puntos seleccionados (controlado). Click alterna; Shift + arrastrar selecciona un área. */
  selected?: ReadonlyArray<ScatterId>
  onSelectedChange?: (ids: ScatterId[]) => void
  /** Puntos resaltados desde afuera (búsqueda, filtros): siempre llevan etiqueta. */
  highlighted?: ReadonlyArray<ScatterId>
  legend?: ReadonlyArray<LegendItem>
  height?: number
  xLabel?: string
  yLabel?: string
  renderTooltip?: (point: ScatterPoint) => ReactNode
  className?: string
}

interface View {
  k: number
  cx: number
  cy: number
}

const PAD = 28
const MAX_ZOOM = 24
const HIT_RADIUS = 14

interface PlotProps extends Pick<ScatterProps, 'points' | 'ariaLabel' | 'onSelectedChange' | 'xLabel' | 'yLabel' | 'renderTooltip'> {
  size: ElementSize
  selected: ReadonlyArray<ScatterId>
  highlighted: ReadonlyArray<ScatterId>
  activeGroup: string | null
}

function Plot({ points, size, ariaLabel, selected, highlighted, onSelectedChange, xLabel, yLabel, renderTooltip, activeGroup }: PlotProps) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean; brush: boolean; view: View; pointerId: number } | null>(null)
  const [hoverId, setHoverId] = useState<ScatterId | null>(null)
  const [brush, setBrush] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)

  const fit = useMemo(() => {
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const p of points) {
      if (p.x < minX) minX = p.x
      if (p.x > maxX) maxX = p.x
      if (p.y < minY) minY = p.y
      if (p.y > maxY) maxY = p.y
    }
    const dx = maxX - minX || 1
    const dy = maxY - minY || 1
    // Escala uniforme: las distancias significan lo mismo en ambos ejes.
    const scale = Math.min((size.width - PAD * 2) / dx, (size.height - PAD * 2) / dy)
    return { scale: Math.max(scale, 1e-9), cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, minX, maxX, minY, maxY }
  }, [points, size.width, size.height])

  const [view, setView] = useState<View>({ k: 1, cx: fit.cx, cy: fit.cy })
  // Si cambian los datos, se vuelve al encuadre completo.
  const fitKey = `${fit.cx}:${fit.cy}:${points.length}`
  const lastFitKey = useRef(fitKey)
  if (lastFitKey.current !== fitKey) {
    lastFitKey.current = fitKey
    setView({ k: 1, cx: fit.cx, cy: fit.cy })
  }

  const s = fit.scale * view.k
  const sx = (x: number) => size.width / 2 + (x - view.cx) * s
  const sy = (y: number) => size.height / 2 - (y - view.cy) * s

  const clampView = (next: View): View => ({
    k: Math.min(MAX_ZOOM, Math.max(1, next.k)),
    cx: next.k <= 1 ? fit.cx : Math.min(fit.maxX, Math.max(fit.minX, next.cx)),
    cy: next.k <= 1 ? fit.cy : Math.min(fit.maxY, Math.max(fit.minY, next.cy)),
  })

  const zoomAt = (factor: number, px = size.width / 2, py = size.height / 2) => {
    setView((prev) => {
      const k = Math.min(MAX_ZOOM, Math.max(1, prev.k * factor))
      const before = fit.scale * prev.k
      const after = fit.scale * k
      const dataX = prev.cx + (px - size.width / 2) / before
      const dataY = prev.cy - (py - size.height / 2) / before
      return clampView({ k, cx: dataX - (px - size.width / 2) / after, cy: dataY + (py - size.height / 2) / after })
    })
  }
  const zoomRef = useRef(zoomAt)
  zoomRef.current = zoomAt

  // La rueda solo hace zoom con Ctrl/⌘ (o pellizco en trackpad): no se secuestra el scroll de la página.
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      const rect = svg.getBoundingClientRect()
      zoomRef.current(Math.exp(-event.deltaY * 0.01), event.clientX - rect.left, event.clientY - rect.top)
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [])

  const selectedSet = useMemo(() => new Set<ScatterId>(selected), [selected])
  const highlightedSet = useMemo(() => new Set<ScatterId>(highlighted), [highlighted])
  const hasEmphasis = selectedSet.size > 0 || highlightedSet.size > 0 || activeGroup !== null
  const isEmphasised = (p: ScatterPoint) => selectedSet.has(p.id) || highlightedSet.has(p.id) || (activeGroup !== null && p.group === activeGroup)

  const byX = useMemo(() => [...points].sort((a, b) => a.x - b.x || a.y - b.y), [points])
  const hovered = hoverId === null ? undefined : points.find((p) => p.id === hoverId)

  function nearest(px: number, py: number): ScatterPoint | undefined {
    let best: ScatterPoint | undefined
    let bestDist = HIT_RADIUS * HIT_RADIUS
    for (const p of points) {
      const d = (sx(p.x) - px) ** 2 + (sy(p.y) - py) ** 2
      if (d < bestDist) {
        bestDist = d
        best = p
      }
    }
    return best
  }

  function local(event: PointerEvent<SVGSVGElement>): [number, number] {
    const rect = event.currentTarget.getBoundingClientRect()
    return [event.clientX - rect.left, event.clientY - rect.top]
  }

  function toggle(id: ScatterId) {
    if (!onSelectedChange) return
    onSelectedChange(selectedSet.has(id) ? selected.filter((v) => v !== id) : [...selected, id])
  }

  function handlePointerDown(event: PointerEvent<SVGSVGElement>) {
    if (event.pointerType === 'touch' && view.k <= 1) return
    const [x, y] = local(event)
    drag.current = { x, y, moved: false, brush: event.shiftKey && Boolean(onSelectedChange), view, pointerId: event.pointerId }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
    const [x, y] = local(event)
    const state = drag.current
    if (!state) {
      setHoverId(nearest(x, y)?.id ?? null)
      return
    }
    const dx = x - state.x
    const dy = y - state.y
    if (!state.moved && Math.hypot(dx, dy) < 4) return
    state.moved = true
    setHoverId(null)
    if (state.brush) {
      setBrush({ x0: Math.min(state.x, x), y0: Math.min(state.y, y), x1: Math.max(state.x, x), y1: Math.max(state.y, y) })
    } else {
      const scale = fit.scale * state.view.k
      setView(clampView({ k: state.view.k, cx: state.view.cx - dx / scale, cy: state.view.cy + dy / scale }))
    }
  }

  function handlePointerUp(event: PointerEvent<SVGSVGElement>) {
    const state = drag.current
    drag.current = null
    const [x, y] = local(event)
    if (state) event.currentTarget.releasePointerCapture?.(state.pointerId)
    if (state?.moved) {
      if (state.brush && brush && onSelectedChange) {
        const inside = points.filter((p) => {
          const px = sx(p.x)
          const py = sy(p.y)
          return px >= brush.x0 && px <= brush.x1 && py >= brush.y0 && py <= brush.y1
        })
        onSelectedChange([...new Set([...selected, ...inside.map((p) => p.id)])])
      }
      setBrush(null)
      return
    }
    const hit = nearest(x, y)
    if (hit) toggle(hit.id)
    else if (selected.length > 0) onSelectedChange?.([])
  }

  function handleKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    const index = hoverId === null ? -1 : byX.findIndex((p) => p.id === hoverId)
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') setHoverId(byX[Math.min(byX.length - 1, index + 1)]?.id ?? null)
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') setHoverId(byX[Math.max(0, index - 1)]?.id ?? null)
    else if ((event.key === 'Enter' || event.key === ' ') && hoverId !== null) toggle(hoverId)
    else if (event.key === '+' || event.key === '=') zoomAt(1.5)
    else if (event.key === '-') zoomAt(1 / 1.5)
    else if (event.key === '0') setView({ k: 1, cx: fit.cx, cy: fit.cy })
    else if (event.key === 'Escape') setHoverId(null)
    else return
    event.preventDefault()
  }

  const radius = Math.min(6, 3.5 + Math.log2(view.k) * 0.6)

  const labels = useMemo(() => {
    const wanted = points.filter((p) => selectedSet.has(p.id) || highlightedSet.has(p.id) || p.id === hoverId)
    // Prioridad: punto bajo el cursor, luego seleccionados, luego resaltados.
    wanted.sort((a, b) => Number(b.id === hoverId) - Number(a.id === hoverId) || Number(selectedSet.has(b.id)) - Number(selectedSet.has(a.id)))
    const visible = wanted
      .map((p) => ({ id: p.id, x: sx(p.x), y: sy(p.y), text: p.label, r: radius + 2 }))
      .filter((p) => p.x >= 0 && p.x <= size.width && p.y >= 0 && p.y <= size.height)
    return placeLabels(visible.slice(0, 60), size)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, selectedSet, highlightedSet, hoverId, view, fit.scale, size.width, size.height, radius])

  return (
    <>
      <svg
        ref={svgRef}
        width={size.width}
        height={size.height}
        role="img"
        aria-label={`${ariaLabel}. ${points.length} puntos. Flechas para recorrer, Enter para seleccionar, más y menos para zoom, cero para restablecer.`}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          if (!drag.current) setHoverId(null)
        }}
        onBlur={() => setHoverId(null)}
        className="block rounded-md border border-line bg-surface select-none"
        style={{ touchAction: view.k > 1 ? 'none' : 'pan-y', cursor: hovered ? 'pointer' : view.k > 1 ? 'grab' : 'default' }}
      >
        <line x1={0} x2={size.width} y1={sy(0)} y2={sy(0)} className="stroke-line" strokeDasharray="2 3" />
        <line x1={sx(0)} x2={sx(0)} y1={0} y2={size.height} className="stroke-line" strokeDasharray="2 3" />
        {xLabel ? (
          <text x={size.width - 10} y={size.height - 10} textAnchor="end" className="fill-ink-subtle text-[11px]">
            {xLabel} →
          </text>
        ) : null}
        {yLabel ? (
          <text x={10} y={16} className="fill-ink-subtle text-[11px]">
            ↑ {yLabel}
          </text>
        ) : null}

        <g>
          {points.map((p) =>
            isEmphasised(p) ? null : (
              <circle key={p.id} cx={sx(p.x)} cy={sy(p.y)} r={radius} fill={p.color} opacity={hasEmphasis ? 0.22 : 0.85} />
            ),
          )}
          {points.map((p) =>
            isEmphasised(p) ? (
              <circle
                key={p.id}
                cx={sx(p.x)}
                cy={sy(p.y)}
                r={radius + (selectedSet.has(p.id) ? 1.5 : 0.5)}
                fill={p.color}
                className={selectedSet.has(p.id) ? 'stroke-ink' : 'stroke-surface'}
                strokeWidth={selectedSet.has(p.id) ? 2 : 1}
              />
            ) : null,
          )}
          {hovered ? (
            <circle cx={sx(hovered.x)} cy={sy(hovered.y)} r={radius + 3.5} fill="none" className="stroke-ink" strokeWidth={1.5} />
          ) : null}
        </g>

        <g pointerEvents="none">
          {labels.map((label) => (
            <text
              key={label.id}
              x={label.x}
              y={label.y}
              dy="0.32em"
              textAnchor={label.anchor}
              className="fill-ink stroke-surface text-[11px] font-medium"
              strokeWidth={3}
              paintOrder="stroke"
              strokeLinejoin="round"
            >
              {label.text}
            </text>
          ))}
        </g>

        {brush ? (
          <rect
            x={brush.x0}
            y={brush.y0}
            width={brush.x1 - brush.x0}
            height={brush.y1 - brush.y0}
            className="fill-accent/10 stroke-accent"
            strokeDasharray="4 3"
          />
        ) : null}
      </svg>

      <div className="absolute top-2 right-2 flex flex-col gap-1 rounded-md border border-line bg-surface p-0.5 shadow-sm">
        <IconButton size="sm" label="Acercar" icon={<ZoomIn className="size-4" aria-hidden />} onClick={() => zoomAt(1.5)} disabled={view.k >= MAX_ZOOM} />
        <IconButton size="sm" label="Alejar" icon={<ZoomOut className="size-4" aria-hidden />} onClick={() => zoomAt(1 / 1.5)} disabled={view.k <= 1} />
        <IconButton
          size="sm"
          label="Restablecer vista"
          icon={<Maximize className="size-4" aria-hidden />}
          onClick={() => setView({ k: 1, cx: fit.cx, cy: fit.cy })}
          disabled={view.k <= 1}
        />
      </div>

      {hovered && !drag.current ? (
        <ChartTooltip x={sx(hovered.x)} y={sy(hovered.y) - radius} bounds={size}>
          {renderTooltip ? (
            renderTooltip(hovered)
          ) : (
            <>
              <TooltipTitle>{hovered.label}</TooltipTitle>
              {hovered.sublabel ? <p className="text-ink-muted">{hovered.sublabel}</p> : null}
            </>
          )}
        </ChartTooltip>
      ) : null}
      <ChartLiveRegion>
        {hovered ? `${hovered.label}${hovered.sublabel ? `, ${hovered.sublabel}` : ''}${selectedSet.has(hovered.id) ? ', seleccionado' : ''}` : ''}
      </ChartLiveRegion>
    </>
  )
}

/**
 * Dispersión 2D (mapa político). Zoom con botones, teclado o Ctrl + rueda; arrastrar para desplazar;
 * click para seleccionar y Shift + arrastrar para seleccionar un área. Las etiquetas evitan superponerse.
 */
export function Scatter({
  points,
  ariaLabel,
  selected = [],
  onSelectedChange,
  highlighted = [],
  legend,
  height = 520,
  xLabel,
  yLabel,
  renderTooltip,
  className,
  ...state
}: ScatterProps) {
  const [activeGroup, setActiveGroup] = useState<string | null>(null)
  const isEmpty = state.empty ?? points.length === 0
  return (
    <figure className={className}>
      {legend && legend.length > 0 && !state.loading && !isEmpty ? (
        <Legend items={legend} className="mb-3" activeKey={activeGroup} onHighlight={setActiveGroup} />
      ) : null}
      <ChartFrame height={height} {...state} empty={isEmpty}>
        {(size) => (
          <Plot
            points={points}
            size={size}
            ariaLabel={ariaLabel}
            selected={selected}
            highlighted={highlighted}
            onSelectedChange={onSelectedChange}
            xLabel={xLabel}
            yLabel={yLabel}
            renderTooltip={renderTooltip}
            activeGroup={activeGroup}
          />
        )}
      </ChartFrame>
      <figcaption className="mt-2 text-xs text-ink-subtle">
        Arrastrá para desplazar · Ctrl + rueda o los botones para hacer zoom · Click para seleccionar · Shift + arrastrar para seleccionar un área
      </figcaption>
    </figure>
  )
}
