import { useMemo, type ReactNode } from 'react'
import { PageFilters } from '@/features/catalogo/components/PageFilters'
import { useAnios } from '@/shared/api/catalog'
import type { PersonaListada, PersonaResumen, PersonaStatsEmbebidas } from '@/shared/api/contracts'
import { METRICAS } from '@/shared/domain/metricas'
import { codecs, filtersToQuery, useFilters, usePageParam, useUrlParam } from '@/shared/filters'
import { fmtDate, fmtInt, fmtPct } from '@/shared/lib/format'
import {
  Badge,
  BlocChip,
  Card,
  DataTable,
  FieldLabel,
  MetricInfo,
  PageHeader,
  Pagination,
  PersonaCell,
  Segmented,
  Select,
  type Column,
  type SortState,
} from '@/shared/ui'
import { OrigenFlags } from '../components/OrigenFlags'
import { useDiputadosIndicadores, usePadron } from '../api/queries'

const LIMIT = 25
const vistaCodec = codecs.enumOf(['actividad', 'padron'] as const)
const MIN_VOTACIONES = [0, 10, 30, 50, 100]
const SORT_INDICADORES: readonly string[] = ['nombre', 'presentismo', 'asistencia', 'lealtad', 'rebeldias', 'intervenciones', 'palabras', 'votaciones', 'ausencias']
const ORDEN_ACTIVIDAD: SortState = { id: 'presentismo', dir: 'desc' }
const ORDEN_PADRON: SortState = { id: 'nombre', dir: 'asc' }
const generoCodec = codecs.optionalEnum(['F', 'M'])
const origenCodec = codecs.optionalEnum(['OFICIAL', 'DERIVADA'])

function Actividad() {
  const { filters } = useFilters()
  const [page, setPage] = usePageParam()
  const [sort, setSort] = useUrlParam<SortState>('orden', codecs.sort, ORDEN_ACTIVIDAD)
  const [minVotaciones, setMinVotaciones] = useUrlParam('minVotaciones', codecs.int(0, 9999), 0)
  const { anioDefault } = useAnios()
  // Los indicadores existen por año o por período (uno solo). Sin ninguno elegido se usa el último año completo.
  const tiempo = filters.periodo !== undefined ? { periodo: filters.periodo } : { anio: filters.anio ?? anioDefault }
  const porPeriodo = filters.periodo !== undefined
  const ready = porPeriodo || tiempo.anio !== undefined
  const orden = SORT_INDICADORES.includes(sort.id) ? sort : ORDEN_ACTIVIDAD
  const { data, isPending, isFetching, error, refetch } = useDiputadosIndicadores(
    { ...filtersToQuery(filters, ['q', 'bloqueId', 'distritoId']), ...tiempo, minVotaciones: minVotaciones > 0 ? minVotaciones : undefined, sort: orden.id, order: orden.dir, page, limit: LIMIT },
    ready,
  )

  const columns = useMemo<Column<PersonaListada>[]>(() => {
    const sinDato = <span className="text-ink-subtle">—</span>
    // En el celular los encabezados largos empujan la tabla fuera de la pantalla: se usa la forma corta.
    const corto = (m: { label: string; short: string }) => (
      <>
        <span className="sm:hidden">{m.short}</span>
        <span className="hidden sm:inline">{m.label}</span>
      </>
    )
    const stat = (p: PersonaListada, pick: (s: PersonaStatsEmbebidas) => ReactNode) => (p.stats ? pick(p.stats) : sinDato)
    return [
      {
        id: 'nombre',
        header: 'Diputado/a',
        sortable: true,
        cell: (p) => (
          // En el celular la columna del nombre se acota para que los indicadores entren sin desplazar la tabla.
          <span className="flex max-w-[10.5rem] min-w-0 items-center gap-2 sm:max-w-none">
            <PersonaCell persona={p} bloque={p.bloque} distrito={p.distrito} />
            <OrigenFlags origen={p.origen} revisionPendiente={p.revisionPendiente} compact />
          </span>
        ),
      },
      {
        id: 'asistencia',
        header: corto(METRICAS.asistencia),
        info: <MetricInfo metrica="asistencia" />,
        numeric: true,
        sortable: true,
        sortFirst: 'desc',
        cell: (p) =>
          stat(p, (s) => (
            <span title={s.sesionesPosibles != null ? `sobre ${fmtInt(s.sesionesPosibles)} sesiones` : porPeriodo ? 'La asistencia oficial solo se calcula por año' : 'Sin diarios de sesiones procesados ese año'}>
              {fmtPct(s.asistenciaSesiones, 1)}
            </span>
          )),
      },
      {
        id: 'presentismo',
        header: corto(METRICAS.presentismo),
        info: <MetricInfo metrica="presentismo" />,
        numeric: true,
        sortable: true,
        sortFirst: 'desc',
        cell: (p) => stat(p, (s) => <span title={`sobre ${fmtInt(s.votaciones)} votaciones nominales`}>{fmtPct(s.presentismo, 1)}</span>),
      },
      {
        id: 'ausencias',
        header: METRICAS.ausencias.short,
        info: <MetricInfo metrica="ausencias" />,
        numeric: true,
        sortable: true,
        sortFirst: 'desc',
        cell: (p) => stat(p, (s) => <span title={`${fmtInt(s.afirmativos)} a favor · ${fmtInt(s.negativos)} en contra · ${fmtInt(s.abstenciones)} abstenciones · ${fmtInt(s.sinVotar)} sin votar`}>{fmtInt(s.ausencias)}</span>),
        responsive: 'hidden sm:table-cell',
      },
      { id: 'lealtad', header: METRICAS.lealtad.short, info: <MetricInfo metrica="lealtad" />, numeric: true, sortable: true, sortFirst: 'desc', cell: (p) => stat(p, (s) => fmtPct(s.lealtadBloque, 1)), responsive: 'hidden sm:table-cell' },
      { id: 'rebeldias', header: METRICAS.rebeldias.short, info: <MetricInfo metrica="rebeldias" />, numeric: true, sortable: true, sortFirst: 'desc', cell: (p) => stat(p, (s) => fmtInt(s.rebeldias)), responsive: 'hidden md:table-cell' },
      { id: 'votaciones', header: 'Votaciones', title: 'Votaciones nominales en las que pudo votar', numeric: true, sortable: true, sortFirst: 'desc', cell: (p) => stat(p, (s) => fmtInt(s.votaciones)), responsive: 'hidden lg:table-cell' },
      { id: 'intervenciones', header: METRICAS.intervenciones.short, info: <MetricInfo metrica="intervenciones" />, numeric: true, sortable: true, sortFirst: 'desc', cell: (p) => stat(p, (s) => fmtInt(s.intervenciones)), responsive: 'hidden md:table-cell' },
      { id: 'palabras', header: METRICAS.palabras.short, info: <MetricInfo metrica="palabras" />, numeric: true, sortable: true, sortFirst: 'desc', cell: (p) => stat(p, (s) => fmtInt(s.palabras)), responsive: 'hidden lg:table-cell' },
    ]
  }, [porPeriodo])

  const recorte = porPeriodo ? `período ${filters.periodo}` : tiempo.anio !== undefined ? `año ${tiempo.anio}` : '…'
  return (
    <>
      <PageFilters fields={['q', 'anio', 'periodo', 'bloque', 'distrito']} qLabel="Buscar diputado/a" qPlaceholder="Apellido o nombre…">
        <Select
          label="Mínimo de votaciones"
          className="w-48"
          value={String(minVotaciones)}
          onChange={(v) => setMinVotaciones(Number(v ?? 0))}
          options={MIN_VOTACIONES.map((n) => ({ value: String(n), label: n === 0 ? 'Sin mínimo' : `${n} o más` }))}
        />
      </PageFilters>
      <Card
        padding="flush"
        as="section"
        title={`Indicadores del ${recorte}`}
        description={
          porPeriodo
            ? 'Ordená por cualquier indicador. Por período legislativo no hay asistencia oficial por sesión: elegí un año para verla.'
            : 'Ordená por cualquier indicador. Asistencia (oficial, por sesión) y presentismo (por votación) son medidas distintas: no se comparan entre sí.'
        }
        footer={data ? <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} onPageChange={setPage} itemsLabel="diputados" /> : undefined}
      >
        <DataTable
          caption={`Diputados e indicadores, ${recorte}`}
          columns={columns}
          rows={data?.data}
          rowKey={(p) => p.id}
          sort={orden}
          onSortChange={setSort}
          loading={isPending}
          fetching={isFetching}
          error={error}
          onRetry={() => void refetch()}
          skeletonRows={12}
          empty="Nadie coincide con estos filtros. Probá quitar alguno."
        />
      </Card>
    </>
  )
}

function Padron() {
  const { filters } = useFilters()
  const [page, setPage] = usePageParam()
  const [sort, setSort] = useUrlParam<SortState>('orden', codecs.sort, ORDEN_PADRON)
  const [genero, setGenero] = useUrlParam('genero', generoCodec, '')
  const [origen, setOrigen] = useUrlParam('origen', origenCodec, '')
  const { data, isPending, isFetching, error, refetch } = usePadron({
    ...filtersToQuery(filters, ['q', 'bloqueId', 'distritoId', 'anio', 'periodo', 'desde', 'hasta']),
    genero: genero || undefined,
    origen: origen || undefined,
    sort: sort.id,
    order: sort.dir,
    page,
    limit: LIMIT,
  })

  const columns = useMemo<Column<PersonaResumen>[]>(
    () => [
      {
        id: 'nombre',
        header: 'Diputado/a',
        sortable: true,
        cell: (p) => (
          <span className="flex items-center gap-2">
            <PersonaCell persona={p} distrito={p.distrito} />
            <OrigenFlags origen={p.origen} revisionPendiente={p.revisionPendiente} compact />
          </span>
        ),
      },
      { id: 'bloque', header: 'Último bloque', sortable: true, cell: (p) => <BlocChip bloque={p.bloque} size="sm" />, responsive: 'hidden sm:table-cell' },
      { id: 'desde', header: 'Desde', sortable: true, sortFirst: 'desc', numeric: true, cell: (p) => fmtDate(p.desde), responsive: 'hidden md:table-cell' },
      { id: 'hasta', header: 'Hasta', sortable: true, sortFirst: 'desc', numeric: true, cell: (p) => fmtDate(p.hasta), responsive: 'hidden md:table-cell' },
      { id: 'mandatos', header: 'Mandatos', numeric: true, title: 'Mandatos del padrón oficial', cell: (p) => fmtInt(p.mandatos), responsive: 'hidden lg:table-cell' },
      { id: 'votos', header: 'Votos', numeric: true, sortable: true, sortFirst: 'desc', cell: (p) => fmtInt(p.votos) },
      { id: 'intervenciones', header: 'Intervenciones', numeric: true, cell: (p) => fmtInt(p.intervenciones), responsive: 'hidden sm:table-cell' },
    ],
    [],
  )

  return (
    <>
      <PageFilters fields={['q', 'anio', 'fechas', 'bloque', 'distrito']} qLabel="Buscar persona" qPlaceholder="Apellido o nombre…">
        <Select label="Género" className="w-32" placeholder="Todos" value={genero || null} onChange={(v) => setGenero(v ?? '')} options={[{ value: 'F', label: 'Mujeres' }, { value: 'M', label: 'Varones' }]} />
        <Select
          label="Origen de la identidad"
          className="w-44"
          placeholder="Todos"
          value={origen || null}
          onChange={(v) => setOrigen(v ?? '')}
          options={[{ value: 'OFICIAL', label: 'Padrón oficial' }, { value: 'DERIVADA', label: 'Derivada de actas' }]}
        />
      </PageFilters>
      <Card
        padding="flush"
        as="section"
        title="Padrón histórico"
        description={
          <>
            Todas las personas que votaron en el recinto desde 1993. Las marcadas <Badge tone="warn">derivada</Badge> no figuran en el padrón oficial: su identidad se reconstruyó desde las actas.
          </>
        }
        footer={data ? <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} onPageChange={setPage} itemsLabel="personas" /> : undefined}
      >
        <DataTable
          caption="Padrón histórico de diputados"
          columns={columns}
          rows={data?.data}
          rowKey={(p) => p.id}
          sort={sort}
          onSortChange={setSort}
          loading={isPending}
          fetching={isFetching}
          error={error}
          onRetry={() => void refetch()}
          skeletonRows={12}
        />
      </Card>
    </>
  )
}

export function DiputadosPage() {
  const [vista, setVista] = useUrlParam('vista', vistaCodec, 'actividad')
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Diputados"
        lede="Cómo votó, cuánto asistió y cuánto habló cada diputado. Elegí un año o un período para ver sus indicadores, o recorré el padrón histórico completo."
        actions={
          <div className="flex flex-col gap-1">
            <FieldLabel>Ver</FieldLabel>
            <Segmented
              label="Vista"
              value={vista}
              onChange={(value) => setVista(value)}
              options={[
                { value: 'actividad', label: 'Indicadores' },
                { value: 'padron', label: 'Padrón histórico' },
              ]}
            />
          </div>
        }
      />
      {vista === 'actividad' ? <Actividad /> : <Padron />}
    </div>
  )
}
