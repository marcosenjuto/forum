import type { ReactNode } from 'react'
import type { PosicionBloque, VotacionResumen } from '@/shared/api/contracts'
import { StackedShareBar } from '@/shared/charts'
import { conteoSegments, type Conteos } from '@/shared/domain/votes'
import { cn } from '@/shared/lib/cn'
import { fmtDate, fmtDateTime, fmtInt } from '@/shared/lib/format'
import { PrefetchLink, ResultadoBadge, Titulo } from '@/shared/ui'
import { AusentesBadge } from './AusentesBadge'
import { TipoVotacionBadge } from './TipoVotacionBadge'

/** Lo que necesita la fila: un `VotacionResumen` entero o una votación vista desde un bloque, que trae la fecha sin hora. */
export interface VotacionFila extends Conteos, Partial<Pick<VotacionResumen, 'fechaHora' | 'tipoMayoria' | 'margen' | 'quorum' | 'dinamica'>> {
  id: number
  titulo: string
  resultado: string | null
  fecha?: string
}

export interface PosturaBloque {
  posicion: PosicionBloque | null
  /** Índice de Rice en esa votación; `null` si nadie votó a favor ni en contra. */
  rice: number | null
}

const POSICION: Record<PosicionBloque, string> = {
  AFIRMATIVO: 'El bloque votó a favor',
  NEGATIVO: 'El bloque votó en contra',
  ABSTENCION: 'El bloque se abstuvo',
  EMPATE: 'El bloque se dividió en partes iguales',
}

export interface VotacionTituloProps {
  votacion: VotacionFila
  /** Fecha en el renglón de metadatos. `'mobile'`: solo en pantallas chicas, para tablas que en las grandes tienen columna de fecha. */
  showDate?: boolean | 'mobile'
  /** Vista de un bloque: los conteos son los de sus integrantes y se dice qué posición tomó. */
  bloque?: PosturaBloque
  /** Solo título, resultado y fecha: para filas que ya muestran otro reparto (p. ej. el de dos bloques). */
  compact?: boolean
  /** Etiqueta propia de la lista (p. ej. si dos bloques votaron igual), en el renglón del resultado. */
  marca?: ReactNode
}

/** Título de una votación + resultado + barra de reparto. Bloque reutilizado en listas de votaciones. */
export function VotacionTitulo({ votacion, showDate = false, bloque, compact = false, marca }: VotacionTituloProps) {
  const hayConteo = !compact && votacion.afirmativos != null
  const fecha = votacion.fechaHora ? fmtDateTime(votacion.fechaHora) : votacion.fecha ? fmtDate(votacion.fecha) : null
  return (
    <span className={cn('flex flex-col', compact ? 'min-w-0 gap-1' : 'min-w-56 gap-1.5')}>
      <PrefetchLink to={`/votaciones/${votacion.id}`} className={cn('rounded-sm font-medium text-ink hover:underline', compact ? 'line-clamp-3 text-sm' : 'line-clamp-2')}>
        <Titulo texto={votacion.titulo} />
      </PrefetchLink>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
        <ResultadoBadge resultado={votacion.resultado} />
        {showDate && fecha ? <span className={cn('num', showDate === 'mobile' && 'md:hidden')}>{fecha}</span> : null}
        {marca}
        <TipoVotacionBadge dinamica={votacion.dinamica} />
        <AusentesBadge dinamica={votacion.dinamica} />
        {bloque?.posicion ? <span className="font-medium text-ink">{POSICION[bloque.posicion]}</span> : null}
        {!compact && votacion.tipoMayoria ? <span>{votacion.tipoMayoria}</span> : null}
        {!compact && votacion.margen != null ? <span className="num" title="Diferencia entre afirmativos y negativos">margen {fmtInt(Math.abs(votacion.margen))}</span> : null}
        {votacion.quorum === false ? <span className="font-medium text-danger">sin quórum</span> : null}
      </span>
      {hayConteo ? (
        <>
          <StackedShareBar size="sm" showLegend={false} ariaLabel={bloque ? 'Cómo votó el bloque' : 'Reparto de votos'} segments={conteoSegments(votacion)} />
          <span className="num text-xs text-ink-muted">
            {bloque ? 'Votos del bloque: ' : null}
            {fmtInt(votacion.afirmativos)} a favor · {fmtInt(votacion.negativos)} en contra · {fmtInt(votacion.abstenciones)} abst. · {fmtInt(votacion.ausentes)} ausentes
          </span>
        </>
      ) : null}
    </span>
  )
}
