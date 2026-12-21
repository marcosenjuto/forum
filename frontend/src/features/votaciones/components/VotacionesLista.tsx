import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { Card, EmptyState, ErrorState, Skeleton } from '@/shared/ui'
import { CohesionEnVotacion } from './CohesionEnVotacion'
import { VotacionTitulo, type PosturaBloque, type VotacionFila } from './VotacionRow'

export interface VotacionListada {
  votacion: VotacionFila
  /** Vista de un bloque: los conteos de `votacion` son los de sus integrantes y la fila suma su posición y su cohesión. */
  bloque?: PosturaBloque
}

export interface VotacionesListaProps {
  titulo: ReactNode
  descripcion?: ReactNode
  /** Controles a la derecha del título (buscador, orden). */
  acciones?: ReactNode
  votaciones: readonly VotacionListada[] | undefined
  loading?: boolean
  /** Se ve la lista anterior mientras llega la nueva (cambio de página, orden o búsqueda). */
  updating?: boolean
  error?: unknown
  onRetry: () => void
  vacio: { title: string; description?: string }
  footer?: ReactNode
}

/** Lista de votaciones con resultado y reparto, en una tarjeta. La usan Inicio (últimas o encontradas) y la ficha de un bloque. */
export function VotacionesLista({ titulo, descripcion, acciones, votaciones, loading = false, updating = false, error, onRetry, vacio, footer }: VotacionesListaProps) {
  return (
    <Card as="section" padding="flush" title={<span aria-live="polite">{titulo}</span>} description={descripcion} actions={acciones} footer={error ? undefined : footer}>
      {error ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : loading || votaciones === undefined ? (
        <div className="flex flex-col gap-4 p-5">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : votaciones.length === 0 ? (
        <EmptyState compact title={vacio.title} description={vacio.description} />
      ) : (
        <ul aria-busy={updating} className={cn('divide-y divide-line transition-opacity duration-150', updating && 'opacity-60')}>
          {votaciones.map(({ votacion, bloque }) => (
            <li key={votacion.id} className="flex items-center gap-4 px-4 py-3 sm:gap-6 sm:px-5">
              <div className="min-w-0 flex-1">
                <VotacionTitulo votacion={votacion} bloque={bloque} showDate />
              </div>
              {bloque ? <CohesionEnVotacion rice={bloque.rice} /> : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
