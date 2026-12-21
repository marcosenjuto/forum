import { useMemo } from 'react'
import { plural } from '@/shared/lib/format'
import { useVotaciones } from '../api/queries'
import type { BusquedaVotaciones } from '../busqueda'
import { VotacionesLista } from './VotacionesLista'

export interface UltimasVotacionesProps {
  limit?: number
  /** Con búsqueda, la lista muestra las votaciones que coinciden (las más recientes primero) y cuántas son. */
  busqueda?: BusquedaVotaciones | null
}

/** Las votaciones más recientes, con resultado y reparto. La lista completa se abre desde la sección ("Ver todas"). */
export function UltimasVotaciones({ limit = 6, busqueda = null }: UltimasVotacionesProps) {
  const { data, isPending, isPlaceholderData, error, refetch } = useVotaciones({ ...busqueda, limit, sort: 'fecha', order: 'desc' })
  const votaciones = useMemo(() => data?.data.map((votacion) => ({ votacion })), [data])
  // Mientras llega la respuesta se ve la lista anterior: su total no es el de esta búsqueda.
  const titulo = !busqueda ? 'Últimas votaciones' : data && !isPlaceholderData ? plural(data.meta.total, 'votación encontrada', 'votaciones encontradas') : 'Buscando…'
  return (
    <VotacionesLista
      titulo={titulo}
      votaciones={votaciones}
      loading={isPending}
      updating={isPlaceholderData}
      error={error}
      onRetry={() => void refetch()}
      vacio={
        busqueda
          ? { title: 'Ninguna votación coincide con esa búsqueda', description: 'Probá con otras palabras del título, un número de orden del día o un expediente (6237-D-2024).' }
          : { title: 'Sin votaciones' }
      }
    />
  )
}
