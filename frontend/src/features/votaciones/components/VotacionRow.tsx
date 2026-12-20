import type { ReactNode } from 'react'
import type { VotacionResumen } from '@/shared/api/contracts'
import { StackedShareBar } from '@/shared/charts'
import { conteoSegments } from '@/shared/domain/votes'
import { cn } from '@/shared/lib/cn'
import { fmtDateTime, fmtInt } from '@/shared/lib/format'
import { PrefetchLink, ResultadoBadge, Titulo } from '@/shared/ui'

export interface VotacionTituloProps {
  votacion: VotacionResumen
  showDate?: boolean
  /** Solo título, resultado y fecha: para filas que ya muestran otro reparto (p. ej. el de dos bloques). */
  compact?: boolean
  /** Etiqueta propia de la lista (p. ej. si dos bloques votaron igual), en el renglón del resultado. */
  marca?: ReactNode
}

/** Título de una votación + resultado + barra de reparto. Bloque reutilizado en listas de votaciones. */
export function VotacionTitulo({ votacion, showDate = false, compact = false, marca }: VotacionTituloProps) {
  const hayConteo = !compact && votacion.afirmativos != null
  return (
    <span className={cn('flex flex-col', compact ? 'min-w-0 gap-1' : 'min-w-56 gap-1.5')}>
      <PrefetchLink to={`/votaciones/${votacion.id}`} className={cn('rounded-sm font-medium text-ink hover:underline', compact ? 'line-clamp-3 text-sm' : 'line-clamp-2')}>
        <Titulo texto={votacion.titulo} />
      </PrefetchLink>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
        <ResultadoBadge resultado={votacion.resultado} />
        {showDate ? <span className="num">{fmtDateTime(votacion.fechaHora)}</span> : null}
        {marca}
        {!compact && votacion.tipoMayoria ? <span>{votacion.tipoMayoria}</span> : null}
        {!compact && votacion.margen != null ? <span className="num" title="Diferencia entre afirmativos y negativos">margen {fmtInt(Math.abs(votacion.margen))}</span> : null}
        {votacion.quorum === false ? <span className="font-medium text-danger">sin quórum</span> : null}
      </span>
      {hayConteo ? (
        <>
          <StackedShareBar size="sm" showLegend={false} ariaLabel="Reparto de votos" segments={conteoSegments(votacion)} />
          <span className="num text-xs text-ink-muted">
            {fmtInt(votacion.afirmativos)} a favor · {fmtInt(votacion.negativos)} en contra · {fmtInt(votacion.abstenciones)} abst. · {fmtInt(votacion.ausentes)} ausentes
          </span>
        </>
      ) : null}
    </span>
  )
}
