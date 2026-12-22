import { PageFilters } from '@/features/catalogo/components/PageFilters'
import { codecs, filtersToQuery, useFilters, usePageParam, useUrlParam } from '@/shared/filters'
import { Card, PageHeader, Pagination, SearchInput, Select, type SortState } from '@/shared/ui'
import { useProyectos } from '../api/queries'
import { ProyectosTable } from '../components/ProyectosTable'
import { ESTADO_PROYECTO_LABEL, ESTADOS_PROYECTO, estadoQuery, TIPO_PROYECTO_LABEL, TIPOS_PROYECTO } from '../tipos'

const ORDEN: SortState = { id: 'fecha', dir: 'desc' }

export function ProyectosPage() {
  const { filters } = useFilters()
  const [page, setPage] = usePageParam()
  const [sort, setSort] = useUrlParam<SortState>('orden', codecs.sort, ORDEN)
  const [tipo, setTipo] = useUrlParam('tipo', codecs.optionalEnum(TIPOS_PROYECTO), '')
  const [estado, setEstado] = useUrlParam('estado', codecs.optionalEnum(ESTADOS_PROYECTO), '')
  const [autor, setAutor] = useUrlParam('autor', codecs.string, '')
  const { data, isPending, isFetching, error, refetch } = useProyectos({
    ...filtersToQuery(filters, ['q', 'anio', 'desde', 'hasta']),
    tipo: tipo || undefined,
    autor: autor.trim().length >= 2 ? autor.trim() : undefined,
    ...estadoQuery(estado),
    sort: sort.id,
    order: sort.dir,
    page,
    limit: 25,
  })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Proyectos" lede="Los expedientes presentados en la Cámara y, cuando llegaron al recinto, las votaciones y los discursos vinculados." />
      <PageFilters
        fields={['q', 'anio', 'fechas']}
        qLabel="Expediente o título"
        qPlaceholder="1234-D-2024, presupuesto…"
        pageFilters={[
          {
            param: 'autor',
            active: autor.trim().length >= 2 ? `Autor/a: ${autor.trim()}` : null,
            control: <SearchInput label="Autor/a" value={autor} onChange={(value) => setAutor(value, { replace: true })} placeholder="Apellido…" className="w-44" />,
          },
          {
            param: 'tipo',
            active: tipo ? (TIPO_PROYECTO_LABEL[tipo] ?? tipo) : null,
            control: <Select label="Tipo" className="w-40" placeholder="Todos" value={tipo || null} onChange={(v) => setTipo(v ?? '')} options={TIPOS_PROYECTO.map((t) => ({ value: t, label: TIPO_PROYECTO_LABEL[t] ?? t }))} />,
          },
          {
            param: 'estado',
            active: estado ? (ESTADO_PROYECTO_LABEL[estado] ?? estado) : null,
            control: <Select label="Trámite" className="w-52" placeholder="Todos" value={estado || null} onChange={(v) => setEstado(v ?? '')} options={ESTADOS_PROYECTO.map((e) => ({ value: e, label: ESTADO_PROYECTO_LABEL[e] }))} />,
          },
        ]}
      />
      <Card as="section" padding="flush" footer={data ? <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} totalEsMinimo={data.meta.totalEsMinimo} onPageChange={setPage} itemsLabel="proyectos" /> : undefined}>
        <ProyectosTable caption="Proyectos" rows={data?.data} sort={sort} onSortChange={setSort} loading={isPending} fetching={isFetching} error={error} onRetry={() => void refetch()} skeletonRows={10} empty="Ningún proyecto coincide con estos filtros." />
      </Card>
    </div>
  )
}
