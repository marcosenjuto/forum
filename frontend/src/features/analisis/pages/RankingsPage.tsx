import { useMemo } from 'react'
import { PageFilters } from '@/features/catalogo/components/PageFilters'
import { useBlocColor } from '@/shared/api/catalog'
import type { MetricaRanking, RankingFila } from '@/shared/api/contracts'
import { RankedBars } from '@/shared/charts'
import { METRICAS } from '@/shared/domain/metricas'
import { codecs, filtersToQuery, useFilters, usePageParam, useUrlParam } from '@/shared/filters'
import { fmtInt, fmtPct } from '@/shared/lib/format'
import { blocShort, personName } from '@/shared/lib/names'
import { Card, DataTable, FieldLabel, Pagination, PersonaCell, Segmented, Select, type Column } from '@/shared/ui'
import { useRanking, useTiempoAnalisis } from '../api/queries'
import { MethodNote } from '../components/MethodNote'

const METRICAS_RANKING = ['presentismo', 'asistencia', 'lealtad', 'rebeldias', 'ausencias', 'intervenciones', 'palabras'] as const satisfies readonly MetricaRanking[]
const ES_PROPORCION: Record<MetricaRanking, boolean> = { presentismo: true, asistencia: true, lealtad: true, rebeldias: false, ausencias: false, intervenciones: false, palabras: false }
const metricaCodec = codecs.enumOf(METRICAS_RANKING)
const sentidoCodec = codecs.enumOf(['desc', 'asc'] as const)

export function RankingsPage() {
  const { filters } = useFilters()
  const colorOf = useBlocColor()
  const { tiempo, ready, etiqueta } = useTiempoAnalisis()
  const [metrica, setMetrica] = useUrlParam('metrica', metricaCodec, 'presentismo')
  const [sentido, setSentido] = useUrlParam('sentido', sentidoCodec, 'desc')
  const [minVotaciones, setMinVotaciones] = useUrlParam('minVotaciones', codecs.int(1, 500), 30)
  const [page, setPage] = usePageParam()
  const { data, isPending, isFetching, error, refetch } = useRanking(
    { ...filtersToQuery(filters, ['q', 'bloqueId', 'distritoId']), ...tiempo, metrica, order: sentido, minVotaciones, page, limit: 20 },
    ready,
  )
  const fmt = useMemo(() => (ES_PROPORCION[metrica] ? (v: number | null) => fmtPct(v, 1) : (v: number | null) => fmtInt(v)), [metrica])
  const meta = METRICAS[metrica]

  const columns = useMemo<Column<RankingFila>[]>(
    () => [
      { id: 'posicion', header: '#', numeric: true, width: '3rem', cell: (r) => <span className="text-ink-subtle">{r.posicion}</span> },
      { id: 'persona', header: 'Diputado/a', cell: (r) => <PersonaCell persona={r.persona} bloque={r.bloque} distrito={r.distrito} /> },
      { id: 'valor', header: meta.short, numeric: true, cell: (r) => <span className="font-semibold">{fmt(r.valor)}</span> },
      { id: 'votaciones', header: 'Votaciones posibles', numeric: true, cell: (r) => fmtInt(r.votacionesPosibles), responsive: 'hidden sm:table-cell' },
      { id: 'presentismo', header: 'Presentismo', numeric: true, cell: (r) => fmtPct(r.presentismo, 1), responsive: 'hidden md:table-cell' },
      { id: 'asistencia', header: 'Asistencia oficial', numeric: true, cell: (r) => fmtPct(r.asistenciaSesiones, 1), responsive: 'hidden lg:table-cell' },
      { id: 'lealtad', header: 'Lealtad', numeric: true, cell: (r) => fmtPct(r.lealtadBloque, 1), responsive: 'hidden lg:table-cell' },
    ],
    [meta, fmt],
  )

  return (
    <>
      <PageFilters fields={['q', 'anio', 'periodo', 'bloque', 'distrito']} qLabel="Buscar diputado/a" qPlaceholder="Apellido…">
        <Select label="Indicador" className="w-56" value={metrica} onChange={(v) => setMetrica(v ?? 'presentismo')} options={METRICAS_RANKING.map((m) => ({ value: m, label: METRICAS[m].label }))} />
        <div className="flex flex-col gap-1">
          <FieldLabel>Orden</FieldLabel>
          <Segmented
            label="Orden"
            value={sentido}
            onChange={(value) => setSentido(value)}
            options={[
              { value: 'desc', label: 'Mayor primero' },
              { value: 'asc', label: 'Menor primero' },
            ]}
          />
        </div>
        <Select
          label="Mínimo de votaciones"
          className="w-40"
          value={minVotaciones}
          onChange={(v) => setMinVotaciones(v ?? 30)}
          options={[1, 10, 30, 50, 100].map((n) => ({ value: n, label: n === 1 ? 'Sin mínimo' : `${n} o más` }))}
        />
      </PageFilters>

      <Card as="section" title={`${meta.label}, ${etiqueta}`} description={meta.help}>
        <RankedBars
          data={(data?.data ?? [])
            .filter((r) => r.valor != null)
            .map((r) => ({
              id: r.persona.id,
              label: personName(r.persona.nombreCompleto),
              sublabel: [blocShort(r.bloque?.nombre), r.distrito?.nombre].filter(Boolean).join(' · '),
              value: r.valor ?? 0,
              color: colorOf(r.bloque),
              to: `/diputados/${r.persona.id}`,
            }))}
          loading={isPending}
          error={error}
          onRetry={() => void refetch()}
          max={ES_PROPORCION[metrica] ? 1 : undefined}
          valueFormat={fmt}
          skeletonRows={10}
          ariaLabel={`Ranking de ${meta.label}`}
          emptyDescription="Nadie alcanza el mínimo de votaciones en este recorte. Probá bajarlo o quitar filtros."
        />
      </Card>
      <Card
        as="section"
        padding="flush"
        title="Tabla completa"
        footer={data ? <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} onPageChange={setPage} itemsLabel="diputados" /> : undefined}
      >
        <DataTable
          caption={`Ranking de ${meta.label}`}
          columns={columns}
          rows={data?.data}
          rowKey={(r) => r.persona.id}
          loading={isPending}
          fetching={isFetching}
          error={error}
          onRetry={() => void refetch()}
          dense
        />
      </Card>
      <MethodNote>
        <p>
          El mínimo de votaciones evita que alguien con muy pocas votaciones (por asumir tarde o dejar la banca) encabece o cierre el ranking por azar. Quienes no tienen dato para el indicador elegido (por
          ejemplo, asistencia oficial en años sin diarios procesados) quedan fuera.
        </p>
      </MethodNote>
    </>
  )
}
