import { etiquetaFase } from '@/features/votaciones/fase'
import type { VotacionResumen } from '@/shared/api/contracts'
import { cn } from '@/shared/lib/cn'
import { fmtTime } from '@/shared/lib/format'
import { PrefetchLink, ResultadoBadge, Titulo } from '@/shared/ui'
import { sesionVotacionHref } from '../links'

export interface VotacionEnTemarioProps {
  reunionId: string
  votacion: VotacionResumen
  activa: boolean
  /** Mostrar el título del acta en vez de la etiqueta de fase (mociones: la etiqueta sola no las distingue). */
  conTitulo?: boolean
}

/** Renglón de una votación dentro del temario: hora, qué se votó y el resultado. Lleva a la votación en la sesión. */
export function VotacionEnTemario({ reunionId, votacion, activa, conTitulo = false }: VotacionEnTemarioProps) {
  return (
    <PrefetchLink
      to={sesionVotacionHref(reunionId, votacion.id)}
      prefetchPath={`/votaciones/${votacion.id}`}
      aria-current={activa ? 'page' : undefined}
      className={cn('flex items-start gap-2 rounded-sm px-2 py-1 text-xs hover:bg-surface-2', activa && 'bg-accent-soft font-medium text-accent hover:bg-accent-soft')}
    >
      <span className="num shrink-0 pt-px text-ink-subtle">{fmtTime(votacion.fechaHora)}</span>
      <span className={cn('min-w-0 flex-1', conTitulo ? 'line-clamp-2' : 'truncate', !activa && 'text-ink')}>{conTitulo ? <Titulo texto={votacion.titulo} /> : etiquetaFase(votacion)}</span>
      <ResultadoBadge resultado={votacion.resultado} className="shrink-0" />
    </PrefetchLink>
  )
}
