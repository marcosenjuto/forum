import type { VotacionResumen } from '@/shared/api/contracts'
import { StackedShareBar } from '@/shared/charts'
import { conteoSegments } from '@/shared/domain/votes'
import { fmtDateTime, fmtInt } from '@/shared/lib/format'
import { PrefetchLink, ResultadoBadge, Titulo } from '@/shared/ui'

/** Título de una votación + resultado + barra de reparto. Bloque reutilizado en listas de votaciones. */
export function VotacionTitulo({ votacion, showDate = false }: { votacion: VotacionResumen; showDate?: boolean }) {
  const hayConteo = votacion.afirmativos != null
  return (
    <span className="flex min-w-56 flex-col gap-1.5">
      <PrefetchLink to={`/votaciones/${votacion.id}`} className="line-clamp-2 rounded-sm font-medium text-ink hover:underline">
        <Titulo texto={votacion.titulo} />
      </PrefetchLink>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
        <ResultadoBadge resultado={votacion.resultado} />
        {showDate ? <span className="num">{fmtDateTime(votacion.fechaHora)}</span> : null}
        {votacion.tipoMayoria ? <span>{votacion.tipoMayoria}</span> : null}
        {votacion.margen != null ? <span className="num" title="Diferencia entre afirmativos y negativos">margen {fmtInt(Math.abs(votacion.margen))}</span> : null}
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
