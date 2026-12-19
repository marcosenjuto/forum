import { useMemo } from 'react'
import { PageFilters } from '@/features/catalogo/components/PageFilters'
import type { ProyectoResumen } from '@/shared/api/contracts'
import { codecs, filtersToQuery, useFilters, usePageParam, useUrlParam } from '@/shared/filters'
import { fmtDate, fmtInt } from '@/shared/lib/format'
import { personName } from '@/shared/lib/names'
import { Badge, Card, DataTable, PageHeader, Pagination, PrefetchLink, SearchInput, Select, type Column, type SortState, Titulo } from '@/shared/ui'
import { useProyectos } from '../api/queries'

const ORDEN: SortState = { id: 'fecha', dir: 'desc' }
const TIPOS = ['LEY', 'RESOLUCION', 'DECLARACION', 'MENSAJE'] as const
const TIPO_LABEL: Record<string, string> = { LEY: 'Ley', RESOLUCION: 'Resolución', DECLARACION: 'Declaración', MENSAJE: 'Mensaje', COMUNICACION: 'Comunicación' }
const ESTADOS = ['votados', 'ley'] as const

export function ProyectosPage() {
  const { filters } = useFilters()
  const [page, setPage] = usePageParam()
  const [sort, setSort] = useUrlParam<SortState>('orden', codecs.sort, ORDEN)
  const [tipo, setTipo] = useUrlParam('tipo', codecs.optionalEnum(TIPOS), '')
  const [estado, setEstado] = useUrlParam('estado', codecs.optionalEnum(ESTADOS), '')
  const [autor, setAutor] = useUrlParam('autor', codecs.string, '')
  const { data, isPending, isFetching, error, refetch } = useProyectos({
    ...filtersToQuery(filters, ['q', 'anio', 'desde', 'hasta']),
    tipo: tipo || undefined,
    autor: autor.trim().length >= 2 ? autor.trim() : undefined,
    conVotacion: estado === 'votados' ? true : undefined,
    conLey: estado === 'ley' ? true : undefined,
    sort: sort.id,
    order: sort.dir,
    page,
    limit: 25,
  })

  const columns = useMemo<Column<ProyectoResumen>[]>(
    () => [
      { id: 'expediente', header: 'Expediente', sortable: true, width: '8.5rem', cell: (p) => <span className="num font-medium whitespace-nowrap">{p.expediente}</span> },
      {
        id: 'titulo',
        header: 'Proyecto',
        cell: (p) => (
          <span className="flex flex-col gap-1">
            <PrefetchLink to={`/proyectos/${p.id}`} className="line-clamp-2 rounded-sm font-medium text-ink hover:underline">
              <Titulo texto={p.titulo} />
            </PrefetchLink>
            <span className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <Badge variant="outline">{TIPO_LABEL[p.tipo] ?? p.tipo}</Badge>
              {p.leyNumero != null ? <Badge tone="ok">Ley {fmtInt(p.leyNumero)}</Badge> : null}
              {p.autor ? <span>{personName(p.autor)}</span> : null}
            </span>
          </span>
        ),
      },
      { id: 'fecha', header: 'Presentado', numeric: true, sortable: true, sortFirst: 'desc', cell: (p) => fmtDate(p.fecha), responsive: 'hidden sm:table-cell' },
      { id: 'votaciones', header: 'Votaciones', numeric: true, cell: (p) => (p.votaciones > 0 ? fmtInt(p.votaciones) : <span className="text-ink-subtle">—</span>) },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Proyectos" lede="Los expedientes presentados en la Cámara y, cuando llegaron al recinto, las votaciones y los discursos vinculados." />
      <PageFilters fields={['q', 'anio', 'fechas']} qLabel="Expediente o título" qPlaceholder="1234-D-2024, presupuesto…">
        <SearchInput label="Autor/a" value={autor} onChange={(value) => setAutor(value, { replace: true })} placeholder="Apellido…" className="w-44" />
        <Select label="Tipo" className="w-40" placeholder="Todos" value={tipo || null} onChange={(v) => setTipo(v ?? '')} options={TIPOS.map((t) => ({ value: t, label: TIPO_LABEL[t] ?? t }))} />
        <Select label="Trámite" className="w-52" placeholder="Todos" value={estado || null} onChange={(v) => setEstado(v ?? '')} options={[{ value: 'votados', label: 'Con votación en el recinto' }, { value: 'ley', label: 'Convertidos en ley' }]} />
      </PageFilters>
      <Card as="section" padding="flush" footer={data ? <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} onPageChange={setPage} itemsLabel="proyectos" /> : undefined}>
        <DataTable caption="Proyectos" columns={columns} rows={data?.data} rowKey={(p) => p.id} sort={sort} onSortChange={setSort} loading={isPending} fetching={isFetching} error={error} onRetry={() => void refetch()} skeletonRows={10} empty="Ningún proyecto coincide con estos filtros." />
      </Card>
    </div>
  )
}
