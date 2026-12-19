import { useState } from 'react'
import { SECCIONES_INICIO } from '@/shared/lib/inicioSecciones'
import { AnchorSection, Card, SearchInput, Segmented, type SortState } from '@/shared/ui'
import { useProyectos } from '../api/queries'
import { estadoQuery, type EstadoProyecto } from '../tipos'
import { ProyectosTable } from './ProyectosTable'

const LIMIT = 8
const ORDEN: SortState = { id: 'fecha', dir: 'desc' }
const TRAMITES: ReadonlyArray<{ value: EstadoProyecto | 'todos'; label: string }> = [
  { value: 'todos', label: 'Todos' },
  { value: 'votados', label: 'Con votación' },
  { value: 'ley', label: 'Leyes' },
]

/** Sección Proyectos de Inicio: los últimos expedientes, con búsqueda y filtro por trámite. */
export function ProyectosSection() {
  const [q, setQ] = useState('')
  const [tramite, setTramite] = useState<EstadoProyecto | 'todos'>('todos')
  const [sort, setSort] = useState<SortState>(ORDEN)
  const query = q.trim()
  const estado = tramite === 'todos' ? '' : tramite
  const { data, isPending, isFetching, error, refetch } = useProyectos({ q: query || undefined, ...estadoQuery(estado), sort: sort.id, order: sort.dir, page: 1, limit: LIMIT })
  // "Ver todos" abre la lista completa con la misma búsqueda, trámite y orden.
  const verTodos = `/proyectos?${new URLSearchParams({ ...(query ? { q: query } : {}), ...(estado ? { estado } : {}), orden: `${sort.id}:${sort.dir}` }).toString()}`

  return (
    <AnchorSection
      id={SECCIONES_INICIO.proyectos}
      title="Proyectos"
      description="Los últimos expedientes presentados y, si llegaron al recinto, sus votaciones."
      actions={
        <>
          <Segmented label="Trámite" size="sm" value={tramite} onChange={setTramite} options={TRAMITES} className="self-center" />
          <SearchInput label="Buscar proyecto" hideLabel value={q} onChange={setQ} placeholder="Expediente o título…" className="w-60" />
        </>
      }
      more={{ to: verTodos, label: 'Ver todos' }}
    >
      <Card as="div" padding="flush">
        <ProyectosTable
          caption="Últimos proyectos"
          rows={data?.data}
          sort={sort}
          onSortChange={setSort}
          loading={isPending}
          fetching={isFetching}
          error={error}
          onRetry={() => void refetch()}
          skeletonRows={LIMIT}
          empty="Ningún proyecto coincide con esa búsqueda."
        />
      </Card>
    </AnchorSection>
  )
}
