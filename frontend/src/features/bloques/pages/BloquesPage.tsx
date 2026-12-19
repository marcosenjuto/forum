import { useMemo } from 'react'
import { PageFilters } from '@/features/catalogo/components/PageFilters'
import { useAnios } from '@/shared/api/catalog'
import type { BloqueListado, BloqueStatsEmbebidas } from '@/shared/api/contracts'
import { METRICAS } from '@/shared/domain/metricas'
import { codecs, filtersToQuery, useFilters, usePageParam, useUrlParam } from '@/shared/filters'
import { fmtDate, fmtInt, fmtPct } from '@/shared/lib/format'
import { Badge, BlocChip, Card, DataTable, MetricInfo, PageHeader, Pagination, Select, type Column, type SortState } from '@/shared/ui'
import { useBloques } from '../api/queries'

const LIMIT = 20
const ORDEN: SortState = { id: 'personas', dir: 'desc' }
const SORT_STATS: readonly string[] = ['miembros', 'cohesion', 'presentismo', 'tasaExito', 'votaciones']
const estadoCodec = codecs.enumOf(['vigentes', 'todos'] as const)

export function BloquesPage() {
  const { filters } = useFilters()
  const [page, setPage] = usePageParam()
  const [sort, setSort] = useUrlParam<SortState>('orden', codecs.sort, ORDEN)
  const [estado, setEstado] = useUrlParam('estado', estadoCodec, 'vigentes')
  const { anioDefault } = useAnios()
  // Los indicadores vienen embebidos cuando se pide un año O un período. Sin ninguno elegido: los vigentes hoy con
  // los indicadores del último año completo, o todos los históricos sin indicadores.
  const explicito = filters.periodo !== undefined || filters.anio !== undefined
  const tiempo: { anio?: number; periodo?: number } =
    filters.periodo !== undefined ? { periodo: filters.periodo } : explicito || estado === 'vigentes' ? { anio: filters.anio ?? anioDefault } : {}
  const conStats = tiempo.anio !== undefined || tiempo.periodo !== undefined
  const recorte = tiempo.periodo !== undefined ? `período ${tiempo.periodo}` : tiempo.anio !== undefined ? String(tiempo.anio) : ''
  const orden = conStats || !SORT_STATS.includes(sort.id) ? sort : ORDEN
  const ready = explicito || estado === 'todos' || anioDefault !== undefined
  const { data, isPending, isFetching, error, refetch } = useBloques(
    {
      ...filtersToQuery(filters, ['q']),
      ...tiempo,
      activo: !explicito && estado === 'vigentes' ? true : undefined,
      sort: orden.id,
      order: orden.dir,
      page,
      limit: LIMIT,
    },
    ready,
  )

  const columns = useMemo<Column<BloqueListado>[]>(() => {
    const stat = (b: BloqueListado, pick: (s: BloqueStatsEmbebidas) => string) =>
      b.stats ? pick(b.stats) : <span className="text-ink-subtle" title={conStats ? `Sin actividad en ${recorte}` : 'Elegí un año o un período para ver indicadores'}>—</span>
    return [
      {
        id: 'nombre',
        header: 'Bloque',
        sortable: true,
        cell: (b) => (
          <span className="flex max-w-[11rem] min-w-0 flex-col gap-0.5 sm:max-w-none">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <BlocChip bloque={b} className="font-medium" />
              {b.activo ? <Badge tone="ok">vigente</Badge> : null}
            </span>
            {b.familia ? <span className="truncate text-xs text-ink-muted">Familia: {b.familia}</span> : null}
          </span>
        ),
      },
      { id: 'personas', header: 'Diputados (histórico)', title: 'Personas distintas que integraron el bloque', numeric: true, sortable: true, sortFirst: 'desc', cell: (b) => fmtInt(b.personas), responsive: 'hidden sm:table-cell' },
      {
        id: 'miembros',
        header: `Miembros ${recorte}`,
        title: 'Diputados que votaron por el bloque en ese recorte (entre paréntesis, el máximo simultáneo)',
        numeric: true,
        sortable: conStats,
        sortFirst: 'desc',
        cell: (b) => stat(b, (s) => (s.miembrosMaxSimultaneos != null && s.miembrosMaxSimultaneos !== s.miembros ? `${fmtInt(s.miembros)} (${fmtInt(s.miembrosMaxSimultaneos)})` : fmtInt(s.miembros))),
      },
      { id: 'cohesion', header: METRICAS.rice.short, info: <MetricInfo metrica="rice" />, numeric: true, sortable: conStats, sortFirst: 'desc', cell: (b) => stat(b, (s) => fmtPct(s.cohesionRiceMedia, 1)) },
      { id: 'presentismo', header: METRICAS.presentismo.short, info: <MetricInfo metrica="presentismo" />, numeric: true, sortable: conStats, sortFirst: 'desc', cell: (b) => stat(b, (s) => fmtPct(s.presentismo, 1)), responsive: 'hidden sm:table-cell' },
      { id: 'tasaExito', header: METRICAS.exito.short, info: <MetricInfo metrica="exito" />, numeric: true, sortable: conStats, sortFirst: 'desc', cell: (b) => stat(b, (s) => fmtPct(s.tasaExito, 1)), responsive: 'hidden md:table-cell' },
      { id: 'votaciones', header: 'Votaciones', title: 'Votaciones nominales en las que participó (entre paréntesis, en cuántas se dividió)', numeric: true, sortable: conStats, sortFirst: 'desc', cell: (b) => stat(b, (s) => (s.votacionesDivididas != null ? `${fmtInt(s.votaciones)} (${fmtInt(s.votacionesDivididas)})` : fmtInt(s.votaciones))), responsive: 'hidden lg:table-cell' },
      { id: 'desde', header: 'Desde', numeric: true, sortable: true, sortFirst: 'desc', cell: (b) => fmtDate(b.desde), responsive: 'hidden xl:table-cell' },
      { id: 'hasta', header: 'Hasta', numeric: true, sortable: true, sortFirst: 'desc', cell: (b) => (b.activo ? 'hoy' : fmtDate(b.hasta)), responsive: 'hidden xl:table-cell' },
    ]
  }, [conStats, recorte])

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Bloques"
        lede="Cada bloque con sus integrantes y cuán unido votó. El color es estable por familia política: los bloques que cambiaron de nombre comparten color."
      />
      <PageFilters fields={['q', 'anio', 'periodo']} qLabel="Buscar bloque" qPlaceholder="Nombre del bloque…">
        {!explicito ? (
          <Select
            label="Mostrar"
            className="w-44"
            value={estado}
            onChange={(value) => setEstado(value ?? 'vigentes')}
            options={[{ value: 'vigentes', label: 'Vigentes hoy' }, { value: 'todos', label: 'Todos (históricos)' }]}
          />
        ) : null}
      </PageFilters>
      <Card
        as="section"
        padding="flush"
        title={explicito ? `Bloques con actividad en ${tiempo.periodo !== undefined ? 'el ' : ''}${recorte}` : estado === 'vigentes' ? 'Bloques vigentes' : 'Todos los bloques'}
        description={conStats ? `Miembros, cohesión, presentismo y éxito corresponden a ${tiempo.periodo !== undefined ? 'el ' : ''}${recorte}. Elegí otro año o período en los filtros.` : 'Elegí un año o un período en los filtros para ver los indicadores de cada bloque.'}
        footer={data ? <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} onPageChange={setPage} itemsLabel="bloques" /> : undefined}
      >
        <DataTable
          caption="Bloques e indicadores"
          columns={columns}
          rows={data?.data}
          rowKey={(b) => b.id}
          sort={orden}
          onSortChange={setSort}
          loading={isPending}
          fetching={isFetching}
          error={error}
          onRetry={() => void refetch()}
          skeletonRows={10}
        />
      </Card>
    </div>
  )
}
