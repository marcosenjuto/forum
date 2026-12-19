import { useState } from 'react'
import { useAnios } from '@/shared/api/catalog'
import { SECCIONES_INICIO } from '@/shared/lib/inicioSecciones'
import { AnchorSection, Card, SearchInput, type SortState } from '@/shared/ui'
import { useDiputadosIndicadores } from '../api/queries'
import { IndicadoresTable, type IndicadorColumna } from './IndicadoresTable'

const COLUMNAS: readonly IndicadorColumna[] = ['nombre', 'asistencia', 'presentismo', 'lealtad', 'intervenciones']
const LIMIT = 10
/** Sin un mínimo, quien estuvo en un puñado de votaciones encabeza cualquier porcentaje. */
const MIN_VOTACIONES = 10
const ORDEN: SortState = { id: 'presentismo', dir: 'desc' }

/** Sección Diputados de Inicio: los primeros de la tabla de indicadores del último año completo, con búsqueda y orden. */
export function DiputadosSection() {
  const { anioDefault } = useAnios()
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<SortState>(ORDEN)
  const query = q.trim()
  const { data, isPending, isFetching, error, refetch } = useDiputadosIndicadores(
    { q: query || undefined, anio: anioDefault, minVotaciones: MIN_VOTACIONES, sort: sort.id, order: sort.dir, page: 1, limit: LIMIT },
    anioDefault !== undefined,
  )
  // "Ver todos" abre la tabla completa con la misma búsqueda y el mismo orden.
  const verTodos = `/diputados?${new URLSearchParams({ ...(query ? { q: query } : {}), orden: `${sort.id}:${sort.dir}`, minVotaciones: String(MIN_VOTACIONES) }).toString()}`
  const anio = anioDefault ?? '…'

  return (
    <AnchorSection
      id={SECCIONES_INICIO.diputados}
      title="Diputados"
      description={`Indicadores de ${anio}, entre quienes pudieron votar en al menos ${MIN_VOTACIONES} votaciones. Ordená por cualquier columna.`}
      actions={<SearchInput label="Buscar diputado/a" hideLabel value={q} onChange={setQ} placeholder="Buscar diputado/a…" className="w-60" />}
      more={{ to: verTodos, label: 'Ver todos' }}
    >
      <Card as="div" padding="flush">
        <IndicadoresTable
          caption={`Diputados e indicadores, año ${anio}`}
          columnas={COLUMNAS}
          rows={data?.data}
          sort={sort}
          onSortChange={setSort}
          loading={isPending}
          fetching={isFetching}
          error={error}
          onRetry={() => void refetch()}
          skeletonRows={LIMIT}
          empty="Nadie coincide con esa búsqueda."
        />
      </Card>
    </AnchorSection>
  )
}
