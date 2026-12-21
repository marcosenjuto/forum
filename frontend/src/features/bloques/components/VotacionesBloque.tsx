import { useMemo } from 'react'
import { busquedaVotaciones } from '@/features/votaciones/busqueda'
import { BuscadorVotaciones } from '@/features/votaciones/components/BuscadorVotaciones'
import { VotacionesLista, type VotacionListada } from '@/features/votaciones/components/VotacionesLista'
import { codecs, usePageParam, useUrlParam } from '@/shared/filters'
import { fmtPct, plural } from '@/shared/lib/format'
import { MetricLabel, Pagination, Select, type SortState } from '@/shared/ui'
import { useBloqueCohesion } from '../api/queries'

const ORDEN: SortState = { id: 'rice', dir: 'asc' }
const ORDENES = [
  { value: 'rice:asc', label: 'Más divididas primero' },
  { value: 'rice:desc', label: 'Más unidas primero' },
  { value: 'fecha:desc', label: 'Más recientes' },
  { value: 'fecha:asc', label: 'Más antiguas' },
]
const POR_PAGINA = 10

/** Las votaciones del bloque en un año, con cómo votó y cuán unido: la misma lista de Inicio, con buscador y orden (en la URL). */
export function VotacionesBloque({ bloqueId, anio }: { bloqueId: string; anio: number | undefined }) {
  const [page, setPage] = usePageParam()
  const [sort, setSort] = useUrlParam<SortState>('orden', codecs.sort, ORDEN)
  const [texto, setTexto] = useUrlParam('q', codecs.string, '')
  const busqueda = busquedaVotaciones(texto)
  const { data, isPending, isPlaceholderData, error, refetch } = useBloqueCohesion(
    bloqueId,
    { anio, ...busqueda, sort: sort.id, order: sort.dir, page, limit: POR_PAGINA },
    anio !== undefined,
  )
  const votaciones = useMemo<VotacionListada[] | undefined>(
    () => data?.data.map((c) => ({ votacion: { ...c, id: c.votacionId }, bloque: { posicion: c.posicionMayoritaria, rice: c.rice } })),
    [data],
  )
  const resumen = data?.meta.resumen
  const titulo = busqueda === null ? `Votaciones de ${anio ?? '…'}` : data && !isPlaceholderData ? plural(data.meta.total, 'votación encontrada', 'votaciones encontradas') : 'Buscando…'

  return (
    <VotacionesLista
      titulo={titulo}
      descripcion={
        resumen && resumen.votacionesConRice > 0 ? (
          <MetricLabel metrica="rice">
            {/* La media del año ya está en los indicadores: acá va solo la de una búsqueda. */}
            {busqueda === null ? null : `Cohesión media: ${fmtPct(resumen.riceMedia, 1)} · `}Cohesión mínima: {fmtPct(resumen.riceMin, 1)} · {plural(resumen.votacionesConRice, 'votación', 'votaciones')} con índice
          </MetricLabel>
        ) : undefined
      }
      acciones={
        <>
          <BuscadorVotaciones value={texto} onChange={(value) => setTexto(value, { replace: true })} />
          <Select
            label="Ordenar votaciones"
            hideLabel
            className="w-52"
            value={`${sort.id}:${sort.dir}`}
            onChange={(value) => {
              const [id = ORDEN.id, dir] = (value ?? '').split(':')
              setSort({ id, dir: dir === 'desc' ? 'desc' : 'asc' })
            }}
            options={ORDENES}
          />
        </>
      }
      votaciones={votaciones}
      loading={isPending}
      updating={isPlaceholderData}
      error={error}
      onRetry={() => void refetch()}
      vacio={busqueda === null ? { title: 'Sin votaciones ese año' } : { title: 'Ninguna votación de este año coincide con esa búsqueda', description: 'Probá con otras palabras del título, un número de orden del día o un expediente (6237-D-2024).' }}
      footer={data && data.meta.total > 0 ? <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} onPageChange={setPage} itemsLabel="votaciones" /> : undefined}
    />
  )
}
