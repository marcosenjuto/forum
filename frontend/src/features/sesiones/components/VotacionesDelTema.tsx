import { etiquetaFase } from '@/features/votaciones/fase'
import type { VotacionResumen } from '@/shared/api/contracts'
import { StackedShareBar } from '@/shared/charts'
import { conteoSegments } from '@/shared/domain/votes'
import { fmtInt, fmtTime } from '@/shared/lib/format'
import { Card, PrefetchLink, ResultadoBadge } from '@/shared/ui'
import { sesionVotacionHref } from '../links'

/** Lo que se votó en un tema: cada votación (en general primero) con su resultado y el reparto de votos. */
export function VotacionesDelTema({ reunionId, votaciones }: { reunionId: string; votaciones: readonly VotacionResumen[] }) {
  if (votaciones.length === 0) return null
  return (
    <Card as="section" padding="flush" title={votaciones.length === 1 ? 'Se votó' : `Se votó (${fmtInt(votaciones.length)} votaciones)`}>
      <ul className="divide-y divide-line">
        {votaciones.map((v) => (
          <li key={v.id}>
            <PrefetchLink to={sesionVotacionHref(reunionId, v.id)} prefetchPath={`/votaciones/${v.id}`} className="grid gap-1.5 px-4 py-2.5 hover:bg-surface-2 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] sm:items-center sm:gap-4 sm:px-5">
              <span className="flex items-center gap-2 text-sm">
                <span className="num text-xs text-ink-subtle">{fmtTime(v.fechaHora)}</span>
                <span className="truncate font-medium text-ink">{etiquetaFase(v)}</span>
                <ResultadoBadge resultado={v.resultado} className="ml-auto sm:ml-0" />
              </span>
              {v.afirmativos != null ? (
                <span className="flex items-center gap-3">
                  <StackedShareBar size="sm" showLegend={false} ariaLabel="Reparto de votos" segments={conteoSegments(v)} className="flex-1" />
                  <span className="num shrink-0 text-xs text-ink-muted">
                    {fmtInt(v.afirmativos)}–{fmtInt(v.negativos)}
                  </span>
                </span>
              ) : (
                <span className="text-xs text-ink-muted">Votación por signos: sin conteo nominal</span>
              )}
            </PrefetchLink>
          </li>
        ))}
      </ul>
    </Card>
  )
}
