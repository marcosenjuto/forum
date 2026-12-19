import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { BloqueRef, ValorVoto } from '@/shared/api/contracts'
import { VOTO_META } from '@/shared/domain/votes'
import type { ElementSize } from '@/shared/lib/hooks'
import { blocName } from '@/shared/lib/names'
import { ChartFrame, ChartLiveRegion, ChartTooltip, Legend, type ChartStateProps, type LegendItem } from './ChartFrame'
import { BANCAS_DIPUTADOS, computeHemiciclo } from './hemicicloGeometry'
import { HemicicloSeatPreview } from './HemicicloSeatPreview'

export type SeatId = string | number

export interface HemicicloSeat {
  /** Id de la persona que ocupa la banca: con él la vista previa busca la foto (sin foto, iniciales). */
  id: SeatId
  /** Nombre de quien ocupa la banca. */
  label: string
  /** Renglón extra de la vista previa (por ejemplo, el distrito). */
  sublabel?: string
  /** Sentido del voto, para la vista previa. `null`: la banca no registra voto. */
  voto?: ValorVoto | null
  /** Bloque de quien ocupa la banca, para la vista previa. `null`: sin bloque. */
  bloque?: BloqueRef | null
  /** Color ya resuelto por quien llama: por bloque (`blocColor`) o por voto (`VOTO_META[voto].color`). */
  color: string
  /** Clave y texto de leyenda (bloque o sentido del voto). */
  group: string
  groupLabel?: string
}

export interface HemicicloProps extends ChartStateProps {
  /**
   * Bancas ocupadas, en el orden en que deben ubicarse de izquierda a derecha
   * (agrupadas por bloque o por voto). Si hay menos que `total`, el resto se dibuja como vacante.
   */
  seats: ReadonlyArray<HemicicloSeat>
  total?: number
  ariaLabel: string
  /** Bancas a resaltar; el resto se atenúa. */
  highlighted?: ReadonlyArray<SeatId>
  selectedId?: SeatId | null
  onSelect?: (seat: HemicicloSeat) => void
  showLegend?: boolean
  /** Contenido en el hueco central (resultado, quórum). */
  center?: ReactNode
  renderTooltip?: (seat: HemicicloSeat) => ReactNode
  className?: string
}

const VIEW_PAD = 0.04

/** Lo que anuncia la región viva: los mismos datos que la vista previa, sin repetir. */
function seatSummary(seat: HemicicloSeat): string {
  const estructurado = seat.voto !== undefined || seat.bloque !== undefined
  const partes = estructurado
    ? [
        seat.label,
        seat.voto === undefined ? null : seat.voto ? VOTO_META[seat.voto].label : 'Sin voto',
        seat.bloque === undefined ? null : blocName(seat.bloque?.nombre) || 'Sin bloque',
      ]
    : [seat.label, seat.groupLabel ?? seat.group]
  return [...partes, seat.sublabel].filter(Boolean).join(', ')
}

interface PlotProps extends Pick<HemicicloProps, 'seats' | 'ariaLabel' | 'onSelect' | 'selectedId' | 'renderTooltip' | 'center'> {
  size: ElementSize
  total: number
  highlighted: ReadonlyArray<SeatId>
  activeGroup: string | null
}

function Plot({ seats, total, size, ariaLabel, highlighted, selectedId, onSelect, renderTooltip, center, activeGroup }: PlotProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const layout = useMemo(() => computeHemiciclo(total), [total])
  const highlightedSet = useMemo(() => new Set<SeatId>(highlighted), [highlighted])

  const r = layout.seatRadius
  const viewW = 2 + (r + VIEW_PAD) * 2
  const viewH = 1 + (r + VIEW_PAD) * 2
  // El SVG se ajusta al contenedor manteniendo proporción (contenido centrado).
  const scale = Math.min(size.width / viewW, size.height / viewH)
  const offsetX = (size.width - viewW * scale) / 2
  const offsetY = (size.height - viewH * scale) / 2
  const px = (x: number) => offsetX + (x + 1 + r + VIEW_PAD) * scale
  const py = (y: number) => offsetY + (1 + r + VIEW_PAD - y) * scale
  const seatR = r * scale

  const hasEmphasis = highlightedSet.size > 0 || activeGroup !== null
  const activeSeat = activeIndex === null ? undefined : seats[activeIndex]
  const activePos = activeIndex === null ? undefined : layout.seats[activeIndex]

  function handleKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    const last = seats.length - 1
    if (last < 0) return
    const current = activeIndex ?? -1
    if (event.key === 'ArrowRight') setActiveIndex(Math.min(last, current + 1))
    else if (event.key === 'ArrowLeft') setActiveIndex(Math.max(0, current - 1))
    else if (event.key === 'PageDown') setActiveIndex(Math.min(last, current + 10))
    else if (event.key === 'PageUp') setActiveIndex(Math.max(0, current - 10))
    else if (event.key === 'Home') setActiveIndex(0)
    else if (event.key === 'End') setActiveIndex(last)
    else if (event.key === 'Escape') setActiveIndex(null)
    else if ((event.key === 'Enter' || event.key === ' ') && activeSeat && onSelect) onSelect(activeSeat)
    else return
    event.preventDefault()
  }

  return (
    <>
      <svg
        width={size.width}
        height={size.height}
        role="img"
        aria-label={`${ariaLabel}. ${seats.length} de ${total} bancas. Flechas para recorrer las bancas${onSelect ? ', Enter para abrir' : ''}.`}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onBlur={() => setActiveIndex(null)}
        onPointerLeave={() => setActiveIndex(null)}
        className="block rounded-sm"
      >
        {layout.seats.map((position) => {
          const seat = seats[position.index]
          const cx = px(position.x)
          const cy = py(position.y)
          if (!seat) {
            return <circle key={`vacante-${position.index}`} cx={cx} cy={cy} r={Math.max(0.5, seatR - 0.75)} fill="none" className="stroke-line-strong" strokeWidth={1} />
          }
          const emphasised = highlightedSet.has(seat.id) || (activeGroup !== null && seat.group === activeGroup)
          const selected = selectedId != null && seat.id === selectedId
          const isActive = activeIndex === position.index
          return (
            <circle
              key={seat.id}
              cx={cx}
              cy={cy}
              r={seatR}
              fill={seat.color}
              opacity={hasEmphasis && !emphasised && !selected && !isActive ? 0.2 : 1}
              className={selected || isActive ? 'stroke-ink' : 'stroke-transparent'}
              strokeWidth={selected || isActive ? 2 : 0}
              style={{ cursor: onSelect ? 'pointer' : 'default', transition: 'opacity 150ms' }}
              onPointerEnter={() => setActiveIndex(position.index)}
              onClick={onSelect ? () => onSelect(seat) : undefined}
            />
          )
        })}
      </svg>

      {center != null ? (
        <div
          className="pointer-events-none absolute left-1/2 flex -translate-x-1/2 flex-col items-center text-center"
          style={{ bottom: offsetY + (r + VIEW_PAD) * scale, width: Math.max(0, 0.36 * 2 * scale - seatR * 4) }}
        >
          {center}
        </div>
      ) : null}

      {activeSeat && activePos ? (
        <ChartTooltip x={px(activePos.x)} y={py(activePos.y) - seatR} bounds={size}>
          {renderTooltip ? renderTooltip(activeSeat) : <HemicicloSeatPreview seat={activeSeat} />}
        </ChartTooltip>
      ) : null}
      <ChartLiveRegion>{activeSeat ? seatSummary(activeSeat) : ''}</ChartLiveRegion>
    </>
  )
}

/** Hemiciclo de 257 bancas. Color, orden y agrupación los decide quien llama: el componente solo dibuja e interactúa. */
export function Hemiciclo({
  seats,
  total = BANCAS_DIPUTADOS,
  ariaLabel,
  highlighted = [],
  selectedId,
  onSelect,
  showLegend = true,
  center,
  renderTooltip,
  className,
  ...state
}: HemicicloProps) {
  const [activeGroup, setActiveGroup] = useState<string | null>(null)
  const isEmpty = state.empty ?? seats.length === 0

  const legend = useMemo(() => {
    const items = new Map<string, LegendItem & { count: number }>()
    for (const seat of seats) {
      const existing = items.get(seat.group)
      if (existing) existing.count += 1
      else items.set(seat.group, { key: seat.group, label: seat.groupLabel ?? seat.group, color: seat.color, count: 1 })
    }
    return [...items.values()].map((item) => ({ ...item, value: item.count }))
  }, [seats])

  return (
    <figure className={className}>
      <ChartFrame aspect={1.9} maxHeight={460} {...state} empty={isEmpty}>
        {(size) => (
          <Plot
            seats={seats}
            total={Math.max(total, seats.length)}
            size={size}
            ariaLabel={ariaLabel}
            highlighted={highlighted}
            selectedId={selectedId}
            onSelect={onSelect}
            renderTooltip={renderTooltip}
            center={center}
            activeGroup={activeGroup}
          />
        )}
      </ChartFrame>
      {showLegend && !state.loading && !isEmpty ? (
        <Legend items={legend} className="mt-4 justify-center" activeKey={activeGroup} onHighlight={setActiveGroup} />
      ) : null}
    </figure>
  )
}
