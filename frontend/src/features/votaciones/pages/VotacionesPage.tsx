import { useMemo } from 'react'
import { PageFilters } from '@/features/catalogo/components/PageFilters'
import { useCatalogos } from '@/shared/api/catalog'
import type { Conteo, VotacionResumen } from '@/shared/api/contracts'
import { codecs, filtersToQuery, useFilters, usePageParam, useUrlParam } from '@/shared/filters'
import { fmtDateTime, fmtInt } from '@/shared/lib/format'
import { Card, DataTable, FieldLabel, PageHeader, Pagination, QuorumBadge, SearchInput, Select, type Column, type SortState } from '@/shared/ui'
import { useVotaciones } from '../api/queries'
import { VotacionTitulo } from '../components/VotacionRow'

const ORDEN: SortState = { id: 'fecha', dir: 'desc' }
/** Etiquetas para los valores que publica `/meta/catalogos`; un valor nuevo se muestra tal cual. */
const RESULTADO_LABEL: Record<string, string> = { AFIRMATIVO: 'Aprobadas', NEGATIVO: 'Rechazadas', EMPATE: 'Empates' }
const TIPO_LABEL: Record<string, string> = { NOMINAL: 'Nominal', SIGNOS: 'Por signos' }
const conConteo = (lista: readonly Conteo[] | undefined, etiquetas: Record<string, string> = {}) =>
  (lista ?? []).map((c) => ({ value: c.valor, label: `${etiquetas[c.valor] ?? c.valor} (${fmtInt(c.cantidad)})` }))
const QUORUM = ['si', 'no'] as const
const MARGEN_MAX = 60

export function VotacionesPage() {
  const { filters } = useFilters()
  const [page, setPage] = usePageParam()
  const [sort, setSort] = useUrlParam<SortState>('orden', codecs.sort, ORDEN)
  // Los valores posibles salen de `/meta/catalogos`: la URL guarda el texto y la API valida.
  const catalogos = useCatalogos().data
  const [resultado, setResultado] = useUrlParam('resultado', codecs.string, '')
  const [tipo, setTipo] = useUrlParam('tipo', codecs.string, '')
  const [mayoria, setMayoria] = useUrlParam('tipoMayoria', codecs.string, '')
  const [ordenDia, setOrdenDia] = useUrlParam('ordenDia', codecs.int(0, 99999), 0)
  const [quorum, setQuorum] = useUrlParam('quorum', codecs.optionalEnum(QUORUM), '')
  // 0 = sin filtro. La API filtra por margen absoluto ≤ N.
  const [ajustada, setAjustada] = useUrlParam('ajustada', codecs.int(0, MARGEN_MAX), 0)
  const [expediente, setExpediente] = useUrlParam('expediente', codecs.string, '')

  const { data, isPending, isFetching, error, refetch } = useVotaciones({
    // `/votaciones` rechaza `distritoId` (400): ese filtro no se ofrece acá y nunca se envía.
    ...filtersToQuery(filters, ['q', 'anio', 'periodo', 'desde', 'hasta', 'bloqueId', 'personaId']),
    resultado: resultado || undefined,
    tipo: tipo || undefined,
    tipoMayoria: mayoria || undefined,
    quorum: quorum === '' ? undefined : quorum === 'si',
    ajustada: ajustada > 0 ? ajustada : undefined,
    expediente: expediente.trim() || undefined,
    ordenDia: ordenDia > 0 ? ordenDia : undefined,
    sort: sort.id,
    order: sort.dir,
    page,
    limit: 25,
  })

  const columns = useMemo<Column<VotacionResumen>[]>(
    () => [
      { id: 'fecha', header: 'Fecha', numeric: true, sortable: true, sortFirst: 'desc', width: '9.5rem', cell: (v) => <span className="whitespace-nowrap">{fmtDateTime(v.fechaHora)}</span> },
      { id: 'titulo', header: 'Votación', cell: (v) => <VotacionTitulo votacion={v} /> },
      { id: 'afirmativos', header: 'A favor', numeric: true, sortable: true, sortFirst: 'desc', cell: (v) => <span className="text-vote-afirmativo-ink">{fmtInt(v.afirmativos)}</span>, responsive: 'hidden md:table-cell' },
      { id: 'negativos', header: 'En contra', numeric: true, sortable: true, sortFirst: 'desc', cell: (v) => <span className="text-vote-negativo-ink">{fmtInt(v.negativos)}</span>, responsive: 'hidden md:table-cell' },
      { id: 'abstenciones', header: 'Abst.', title: 'Abstenciones', numeric: true, sortable: true, sortFirst: 'desc', cell: (v) => fmtInt(v.abstenciones), responsive: 'hidden lg:table-cell' },
      { id: 'ausentes', header: 'Ausentes', numeric: true, sortable: true, sortFirst: 'desc', cell: (v) => fmtInt(v.ausentes), responsive: 'hidden lg:table-cell' },
      { id: 'margen', header: 'Margen', title: 'Afirmativos menos negativos', numeric: true, sortable: true, sortFirst: 'asc', cell: (v) => (v.margen == null ? '—' : fmtInt(v.margen)), responsive: 'hidden sm:table-cell' },
      { id: 'presentes', header: 'Quórum', sortable: true, sortFirst: 'asc', title: 'Ordena por presentes', cell: (v) => <QuorumBadge quorum={v.quorum} compact />, responsive: 'hidden xl:table-cell' },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Votaciones" lede="Todas las votaciones nominales del recinto desde 1993: qué se votó, cómo salió y por cuánto. Filtrá por bloque o diputado para ver solo aquellas en las que participaron." />
      <PageFilters fields={['q', 'anio', 'periodo', 'fechas', 'bloque', 'persona']} qLabel="Buscar en el título" qPlaceholder="presupuesto, expediente…">
        <Select label="Resultado" className="w-44" placeholder="Todos" value={resultado || null} onChange={(v) => setResultado(v ?? '')} options={conConteo(catalogos?.resultados, RESULTADO_LABEL)} />
        <Select label="Mayoría requerida" className="w-52" placeholder="Cualquiera" value={mayoria || null} onChange={(v) => setMayoria(v ?? '')} options={conConteo(catalogos?.tiposMayoria)} />
        <Select label="Quórum" className="w-36" placeholder="Todas" value={quorum || null} onChange={(v) => setQuorum(v ?? '')} options={[{ value: 'si', label: 'Con quórum' }, { value: 'no', label: 'Sin quórum' }]} />
        <Select label="Tipo" className="w-44" placeholder="Todos" value={tipo || null} onChange={(v) => setTipo(v ?? '')} options={conConteo(catalogos?.tiposVotacion, TIPO_LABEL)} />
        <SearchInput label="Expediente" value={expediente} onChange={(value) => setExpediente(value, { replace: true })} placeholder="6237-D-2024" className="w-40" />
        <label className="flex w-32 flex-col gap-1">
          <FieldLabel>Orden del día</FieldLabel>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            placeholder="N.º"
            value={ordenDia > 0 ? ordenDia : ''}
            onChange={(event) => setOrdenDia(Math.max(0, Math.trunc(Number(event.target.value)) || 0), { replace: true })}
            className="num h-9 w-full rounded-md border border-line-strong bg-surface px-2.5 text-sm text-ink placeholder:text-ink-subtle"
          />
        </label>
        <label className="flex w-56 flex-col gap-1">
          <FieldLabel>Votaciones ajustadas: {ajustada > 0 ? `margen de hasta ${ajustada} votos` : 'sin límite'}</FieldLabel>
          <input
            type="range"
            min={0}
            max={MARGEN_MAX}
            step={1}
            value={ajustada}
            onChange={(event) => setAjustada(Number(event.target.value), { replace: true })}
            className="h-9 w-full accent-(--accent)"
            aria-valuetext={ajustada > 0 ? `hasta ${ajustada} votos de diferencia` : 'sin límite'}
          />
        </label>
      </PageFilters>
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
