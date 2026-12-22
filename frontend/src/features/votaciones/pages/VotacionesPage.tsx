import { useMemo } from 'react'
import type { VotacionResumen } from '@/shared/api/contracts'
import { codecs, usePageParam, useUrlParam } from '@/shared/filters'
import { fmtDateTime, fmtInt } from '@/shared/lib/format'
import { Card, DataTable, PageHeader, Pagination, QuorumBadge, type Column, type SortState } from '@/shared/ui'
import { useVotaciones } from '../api/queries'
import { VotacionesFiltros } from '../components/VotacionesFiltros'
import { VotacionTitulo } from '../components/VotacionRow'
import { useFiltrosVotaciones } from '../useFiltrosVotaciones'

const ORDEN: SortState = { id: 'fecha', dir: 'desc' }

export function VotacionesPage() {
  const filtros = useFiltrosVotaciones()
  const [page, setPage] = usePageParam()
  const [sort, setSort] = useUrlParam<SortState>('orden', codecs.sort, ORDEN)
  const { data, isPending, isFetching, error, refetch } = useVotaciones({ ...filtros.query, sort: sort.id, order: sort.dir, page, limit: 25 })

  const columns = useMemo<Column<VotacionResumen>[]>(
    () => [
      { id: 'fecha', header: 'Fecha', numeric: true, sortable: true, sortFirst: 'desc', sortLabels: { desc: 'Más recientes', asc: 'Más antiguas' }, width: '9.5rem', responsive: 'hidden md:table-cell', cell: (v) => <span className="whitespace-nowrap">{fmtDateTime(v.fechaHora)}</span> },
      { id: 'titulo', header: 'Votación', cell: (v) => <VotacionTitulo votacion={v} showDate="mobile" /> },
      { id: 'afirmativos', header: 'A favor', numeric: true, sortable: true, sortFirst: 'desc', cell: (v) => <span className="text-vote-afirmativo-ink">{fmtInt(v.afirmativos)}</span>, responsive: 'hidden md:table-cell' },
      { id: 'negativos', header: 'En contra', numeric: true, sortable: true, sortFirst: 'desc', cell: (v) => <span className="text-vote-negativo-ink">{fmtInt(v.negativos)}</span>, responsive: 'hidden md:table-cell' },
      { id: 'abstenciones', header: 'Abst.', title: 'Abstenciones', numeric: true, sortable: true, sortFirst: 'desc', cell: (v) => fmtInt(v.abstenciones), responsive: 'hidden lg:table-cell' },
      { id: 'ausentes', header: 'Ausentes', numeric: true, sortable: true, sortFirst: 'desc', cell: (v) => fmtInt(v.ausentes), responsive: 'hidden lg:table-cell' },
      { id: 'margen', header: 'Margen', title: 'Afirmativos menos negativos', numeric: true, sortable: true, sortFirst: 'asc', sortLabels: { asc: 'Más ajustadas', desc: 'Más holgadas' }, cell: (v) => (v.margen == null ? '—' : fmtInt(v.margen)), responsive: 'hidden sm:table-cell' },
      { id: 'presentes', header: 'Quórum', sortable: true, sortFirst: 'asc', sortLabels: { asc: 'Menos presentes', desc: 'Más presentes' }, title: 'Ordena por presentes', cell: (v) => <QuorumBadge quorum={v.quorum} compact />, responsive: 'hidden xl:table-cell' },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <PageHeader title="Votaciones" />
      <VotacionesFiltros filtros={filtros} />
      <Card
        as="section"
        padding="flush"
        footer={data ? <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} onPageChange={setPage} itemsLabel="votaciones" /> : undefined}
      >
        <DataTable
          caption="Votaciones"
          columns={columns}
          rows={data?.data}
          rowKey={(v) => v.id}
          sort={sort}
          onSortChange={setSort}
          mobileSort
          loading={isPending}
          fetching={isFetching}
          error={error}
          onRetry={() => void refetch()}
          skeletonRows={10}
          empty="Ninguna votación coincide con estos filtros."
        />
      </Card>
    </div>
  )
}
