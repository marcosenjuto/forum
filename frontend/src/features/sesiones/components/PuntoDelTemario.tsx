import { cn } from '@/shared/lib/cn'
import { PrefetchLink, Titulo } from '@/shared/ui'
import { sesionTemaHref, sesionVotacionHref } from '../links'
import type { PuntoVotado } from '../temario'
import { VotacionEnTemario } from './VotacionEnTemario'

export interface PuntoDelTemarioProps {
  reunionId: string
  punto: PuntoVotado
  temaActivo: string | null
  votacionActiva: number | null
}

/**
 * Un proyecto votado en la sesión: su título (lleva al tema del diario donde se debatió, o a la votación en general
 * si no hay diario) y debajo cada votación, la general primero.
 */
export function PuntoDelTemario({ reunionId, punto, temaActivo, votacionActiva }: PuntoDelTemarioProps) {
  const tema = punto.temas[0]
  const primera = punto.votaciones[0]
  const href = tema ? sesionTemaHref(reunionId, tema.id) : primera ? sesionVotacionHref(reunionId, primera.id) : null
  const activo = punto.temas.some((t) => t.id === temaActivo)
  return (
    <li className="flex flex-col gap-0.5 px-2 py-2">
      {href ? (
        <PrefetchLink
          to={href}
          prefetchPath={false}
          aria-current={activo ? 'page' : undefined}
          className={cn('rounded-sm px-2 py-1 text-sm leading-snug font-medium text-ink hover:bg-surface-2', activo && 'bg-accent-soft text-accent hover:bg-accent-soft')}
        >
          {punto.ordenDia ? <span className="num mr-1.5 text-xs font-normal text-ink-subtle">OD {punto.ordenDia}</span> : null}
          <Titulo texto={punto.titulo} className="line-clamp-3" />
        </PrefetchLink>
      ) : null}
      <ul className="ml-2 border-l border-line pl-1">
        {punto.votaciones.map((v) => (
          <li key={v.id}>
            <VotacionEnTemario reunionId={reunionId} votacion={v} activa={v.id === votacionActiva} />
          </li>
        ))}
      </ul>
    </li>
  )
}
