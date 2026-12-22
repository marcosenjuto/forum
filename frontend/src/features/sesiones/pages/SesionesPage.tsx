import { useMemo } from 'react'
import { PageFilters } from '@/features/catalogo/components/PageFilters'
import { useCatalogos } from '@/shared/api/catalog'
import type { ReunionResumen } from '@/shared/api/contracts'
import { codecs, filtersToQuery, useFilters, usePageParam, useUrlParam } from '@/shared/filters'
import { fmtDateTime, fmtInt } from '@/shared/lib/format'
import { Badge, Card, DataTable, PageHeader, Pagination, PrefetchLink, Select, type Column, type SortState } from '@/shared/ui'
import { useReuniones } from '../api/queries'
import { sesionTitulo } from '../estados'

const ORDEN: SortState = { id: 'inicio', dir: 'desc' }
const CON = ['votaciones', 'intervenciones'] as const
const CON_LABEL = { votaciones: 'Con votaciones', intervenciones: 'Con diario procesado' } as const
const CAMARA_LABEL: Record<string, string> = { DIPUTADOS: 'Diputados', ASAMBLEA: 'Asamblea Legislativa', SENADO: 'Senado' }

export function SesionesPage() {
  const { filters } = useFilters()
  const catalogos = useCatalogos().data
  const [page, setPage] = usePageParam()
  const [sort, setSort] = useUrlParam<SortState>('orden', codecs.sort, ORDEN)
  const [con, setCon] = useUrlParam('con', codecs.optionalEnum(CON), '')
  const [camara, setCamara] = useUrlParam('camara', codecs.string, '')
  const [tipo, setTipo] = useUrlParam('tipo', codecs.string, '')
  const { data, isPending, isFetching, error, refetch } = useReuniones({
    ...filtersToQuery(filters, ['anio', 'periodo', 'desde', 'hasta']),
    tipo: tipo || undefined,
    conVotaciones: con === 'votaciones' ? true : undefined,
    conIntervenciones: con === 'intervenciones' ? true : undefined,
    camara: camara || undefined,
    sort: sort.id,
    order: sort.dir,
    page,
    limit: 25,
  })

  const columns = useMemo<Column<ReunionResumen>[]>(
    () => [
      { id: 'inicio', header: 'Inicio', numeric: true, sortable: true, sortFirst: 'desc', width: '10rem', cell: (r) => <span className="whitespace-nowrap">{fmtDateTime(r.inicio)}</span> },
      {
        id: 'sesion',
        header: 'Sesión',
        cell: (r) => (
          <span className="flex flex-wrap items-center gap-2">
            <PrefetchLink to={`/sesiones/${r.id}`} className="rounded-sm font-medium text-ink hover:underline">
              {sesionTitulo(r)}
            </PrefetchLink>
            {r.camara !== 'DIPUTADOS' ? <Badge variant="outline">{CAMARA_LABEL[r.camara] ?? r.camara}</Badge> : null}
          </span>
        ),
      },
      { id: 'periodo', header: 'Período', numeric: true, sortable: true, sortFirst: 'desc', cell: (r) => `${r.periodo} · reunión ${r.reunionNo}`, responsive: 'hidden md:table-cell' },
      { id: 'fin', header: 'Fin', numeric: true, cell: (r) => <span className="whitespace-nowrap">{fmtDateTime(r.fin)}</span>, responsive: 'hidden lg:table-cell' },
      { id: 'votaciones', header: 'Votaciones', numeric: true, sortable: true, sortFirst: 'desc', cell: (r) => fmtInt(r.votaciones) },
      { id: 'intervenciones', header: 'Intervenciones', numeric: true, sortable: true, sortFirst: 'desc', title: 'Turnos de palabra en el Diario de Sesiones (si está procesado)', cell: (r) => (r.intervenciones > 0 ? fmtInt(r.intervenciones) : <span className="text-ink-subtle">—</span>) },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Sesiones" lede="Cada reunión del recinto: quiénes estuvieron, qué se votó, cuánta gente había en cada votación y qué se dijo." />
      {/* Tipo de sesión y cuerpo: valores y cantidades de /meta/catalogos; la API filtra por tipo exacto. */}
      <PageFilters
        fields={['anio', 'periodo', 'fechas']}
        pageFilters={[
          {
            param: 'tipo',
            active: tipo || null,
            control: (
              <Select
                label="Tipo de sesión"
                className="w-56"
                placeholder="Todos"
                value={tipo || null}
                onChange={(v) => setTipo(v ?? '')}
                options={(catalogos?.tiposReunion ?? []).map((t) => ({ value: t.valor, label: `${t.valor} (${fmtInt(t.cantidad)})` }))}
              />
            ),
          },
          {
            param: 'con',
            active: con ? CON_LABEL[con] : null,
            control: <Select label="Con contenido" className="w-48" placeholder="Todas" value={con || null} onChange={(v) => setCon(v ?? '')} options={CON.map((value) => ({ value, label: CON_LABEL[value] }))} />,
          },
          {
            param: 'camara',
            active: camara ? (CAMARA_LABEL[camara] ?? camara) : null,
            control: <Select label="Cuerpo" className="w-48" placeholder="Todos" value={camara || null} onChange={(v) => setCamara(v ?? '')} options={(catalogos?.camaras ?? []).map((c) => ({ value: c.valor, label: `${CAMARA_LABEL[c.valor] ?? c.valor} (${fmtInt(c.cantidad)})` }))} />,
          },
        ]}
      />
      <Card as="section" padding="flush" footer={data ? <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} onPageChange={setPage} itemsLabel="sesiones" /> : undefined}>
        <DataTable
          caption="Sesiones"
          columns={columns}
          rows={data?.data}
          rowKey={(r) => r.id}
          sort={sort}
          onSortChange={setSort}
          loading={isPending}
          fetching={isFetching}
          error={error}
          onRetry={() => void refetch()}
          skeletonRows={10}
          empty="Ninguna sesión coincide con estos filtros."
        />
      </Card>
    </div>
  )
}
