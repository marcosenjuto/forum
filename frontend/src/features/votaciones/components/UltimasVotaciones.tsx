import { plural } from '@/shared/lib/format'
import { Card, EmptyState, ErrorState, Skeleton } from '@/shared/ui'
import { useVotaciones } from '../api/queries'
import type { BusquedaVotaciones } from '../busqueda'
import { VotacionTitulo } from './VotacionRow'

export interface UltimasVotacionesProps {
  limit?: number
  /** Con búsqueda, la lista muestra las votaciones que coinciden (las más recientes primero) y cuántas son. */
  busqueda?: BusquedaVotaciones | null
}

/** Las votaciones más recientes, con resultado y reparto. La lista completa se abre desde la sección ("Ver todas"). */
export function UltimasVotaciones({ limit = 6, busqueda = null }: UltimasVotacionesProps) {
  const ultimas = useVotaciones({ ...busqueda, limit, sort: 'fecha', order: 'desc' })
  // Mientras llega la respuesta se ve la lista anterior: su total no es el de esta búsqueda.
  const titulo = !busqueda
    ? 'Últimas votaciones'
    : ultimas.data && !ultimas.isPlaceholderData
      ? plural(ultimas.data.meta.total, 'votación encontrada', 'votaciones encontradas')
      : 'Buscando…'
  return (
    <Card as="section" padding="flush" title={<span aria-live="polite">{titulo}</span>}>
      {ultimas.error ? (
        <ErrorState error={ultimas.error} onRetry={() => void ultimas.refetch()} />
      ) : ultimas.isPending ? (
        <div className="flex flex-col gap-4 p-5">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : ultimas.data.data.length === 0 ? (
        busqueda ? (
          <EmptyState compact title="Ninguna votación coincide con esa búsqueda" description="Probá con otras palabras del título, un número de orden del día o un expediente (6237-D-2024)." />
        ) : (
          <EmptyState compact title="Sin votaciones" />
        )
      ) : (
        <ul className="divide-y divide-line">
          {ultimas.data.data.map((v) => (
            <li key={v.id} className="px-4 py-3 sm:px-5">
              <VotacionTitulo votacion={v} showDate />
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
