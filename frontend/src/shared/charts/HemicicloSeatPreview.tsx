import { DiputadoPreview } from '@/shared/ui/DiputadoPreview'
import type { HemicicloSeat } from './Hemiciclo'

/**
 * Vista previa por defecto de una banca: la del diputado que la ocupa (foto, nombre, voto, bloque).
 * Si quien llama no pasa `voto` ni `bloque`, se muestra la marca de color con su grupo (lo mismo que la leyenda).
 */
export function HemicicloSeatPreview({ seat }: { seat: HemicicloSeat }) {
  const estructurado = seat.voto !== undefined || seat.bloque !== undefined
  return (
    <DiputadoPreview nombre={seat.label} personaId={String(seat.id)} voto={seat.voto} bloque={seat.bloque}>
      {estructurado ? null : (
        <p className="flex min-w-0 items-center gap-1.5 text-ink-muted">
          <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: seat.color }} />
          <span className="truncate">{seat.groupLabel ?? seat.group}</span>
        </p>
      )}
      {seat.sublabel ? <p className="text-ink-muted">{seat.sublabel}</p> : null}
    </DiputadoPreview>
  )
}
