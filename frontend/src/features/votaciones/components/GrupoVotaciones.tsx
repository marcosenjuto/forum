import type { VotacionResumen } from '@/shared/api/contracts'
import { cn } from '@/shared/lib/cn'
import { fmtTime } from '@/shared/lib/format'
import { PrefetchLink, ResultadoBadge } from '@/shared/ui'
import { etiquetaFase, ordenarGrupo } from '../fase'

export interface GrupoVotacionesProps {
  /** Las votaciones del grupo (la actual incluida). Con menos de dos no se muestra nada. */
  votaciones: readonly VotacionResumen[]
  actual: number
  /** A dónde lleva cada una: la ficha de la votación o la votación dentro de su sesión. */
  hrefDe: (votacion: VotacionResumen) => string
  className?: string
}

/** Las votaciones del mismo proyecto en la sesión: en general y cada particular, con su resultado. La actual queda marcada. */
export function GrupoVotaciones({ votaciones, actual, hrefDe, className }: GrupoVotacionesProps) {
  if (votaciones.length < 2) return null
  return (
    <nav aria-label="Votaciones del mismo proyecto" className={className}>
      <ul className="flex flex-wrap gap-1.5">
        {ordenarGrupo(votaciones).map((v) => {
          const activa = v.id === actual
          return (
            <li key={v.id}>
              <PrefetchLink
                to={hrefDe(v)}
                prefetchPath={`/votaciones/${v.id}`}
                aria-current={activa ? 'page' : undefined}
                title={`${fmtTime(v.fechaHora)} · ${v.titulo}`}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs',
                  activa ? 'border-accent bg-accent-soft font-medium text-accent' : 'border-line bg-surface text-ink hover:border-line-strong',
                )}
              >
                {etiquetaFase(v)}
                <ResultadoBadge resultado={v.resultado} className="scale-90" />
              </PrefetchLink>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
