import { useMemo } from 'react'
import { PageFilters } from '@/features/catalogo/components/PageFilters'
import { useVotaciones } from '@/features/votaciones/api/queries'
import { VotacionTitulo } from '@/features/votaciones/components/VotacionRow'
import type { ReunionStats, VotacionResumen } from '@/shared/api/contracts'
import { TimeSeries } from '@/shared/charts'
import { QUORUM } from '@/shared/domain/votes'
import { filtersToQuery, useFilters, usePageParam } from '@/shared/filters'
import { fmtDate, fmtDateTime, fmtDuration, fmtInt, fmtPct, isoToDate } from '@/shared/lib/format'
import { Card, DataTable, Pagination, PrefetchLink, Stat, type Column } from '@/shared/ui'
import { useQuorumReuniones } from '../api/queries'
import { MethodNote } from '../components/MethodNote'

export function QuorumPage() {
  const { filters } = useFilters()
  const [page, setPage] = usePageParam()
  const tiempo = filtersToQuery(filters, ['anio', 'periodo', 'desde', 'hasta'])
  const { data, isPending, error, refetch } = useQuorumReuniones(tiempo)
  const sinQuorum = useVotaciones({ ...tiempo, quorum: false, sort: 'fecha', order: 'desc', page, limit: 10 })

  const conDatos = useMemo(() => (data ?? []).filter((r) => r.presentesMediana != null), [data])
  // `sinQuorum` viene del acta (alguna votación registrada sin quórum): no se deduce de la cantidad de presentes.
  const caidas = useMemo(() => (data ?? []).filter((r) => r.sinQuorum).sort((a, b) => b.fecha.localeCompare(a.fecha)), [data])
  const series = useMemo(
    () => [
      { id: 'mediana', label: 'Presentes (mediana de la sesión)', color: 'var(--accent)', points: conDatos.map((r) => ({ x: isoToDate(r.fecha), y: r.presentesMediana })) },
      { id: 'min', label: 'Mínimo de la sesión', color: 'var(--vote-negativo)', dashed: true, points: conDatos.map((r) => ({ x: isoToDate(r.fecha), y: r.presentesMin })) },
    ],
    [conDatos],
  )
  const medianaGlobal = useMemo(() => {
    const values = conDatos.map((r) => r.presentesMediana as number).sort((a, b) => a - b)
    return values.length > 0 ? values[Math.floor(values.length / 2)] : null
  }, [conDatos])

  const colsCaidas = useMemo<Column<ReunionStats>[]>(
    () => [
      {
        id: 'fecha',
        header: 'Sesión',
        cell: (r) =>
          r.reunionId ? (
            <PrefetchLink to={`/sesiones/${r.reunionId}`} className="rounded-sm font-medium text-ink hover:underline">
              {fmtDate(r.fecha)} · período {r.periodo}, reunión {r.reunionNo}
            </PrefetchLink>
          ) : (
            `${fmtDate(r.fecha)} · período ${r.periodo}, reunión ${r.reunionNo}`
          ),
      },
      { id: 'sin', header: 'Votaciones sin quórum', numeric: true, cell: (r) => <span className="font-semibold text-danger">{fmtInt(r.votacionesSinQuorum)}</span> },
      { id: 'min', header: 'Mínimo de presentes', numeric: true, cell: (r) => fmtInt(r.presentesMin) },
      { id: 'mediana', header: 'Mediana', numeric: true, cell: (r) => fmtInt(r.presentesMediana), responsive: 'hidden sm:table-cell' },
      { id: 'max', header: 'Máximo', numeric: true, cell: (r) => fmtInt(r.presentesMax), responsive: 'hidden sm:table-cell' },
      { id: 'votaciones', header: 'Votaciones', numeric: true, cell: (r) => fmtInt(r.votacionesNominales), responsive: 'hidden md:table-cell' },
      { id: 'duracion', header: 'Duración', numeric: true, cell: (r) => fmtDuration(r.duracionMin), responsive: 'hidden md:table-cell' },
    ],
    [],
  )
  const colsVot = useMemo<Column<VotacionResumen>[]>(
    () => [
      { id: 'fecha', header: 'Fecha', numeric: true, width: '9.5rem', cell: (v) => <span className="whitespace-nowrap">{fmtDateTime(v.fechaHora)}</span> },
      { id: 'titulo', header: 'Votación', cell: (v) => <VotacionTitulo votacion={v} /> },
      { id: 'presentes', header: 'Presentes', numeric: true, cell: (v) => <span className="font-semibold text-danger">{fmtInt(v.presentes)}</span> },
    ],
    [],
  )

  return (
    <>
      <PageFilters fields={['anio', 'periodo', 'fechas']} />
      <Card as="section">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4">
          <Stat label="Sesiones con votaciones" value={fmtInt(conDatos.length)} loading={isPending} />
          <Stat label="Presentes típicos" value={fmtInt(medianaGlobal)} hint="mediana de las sesiones" loading={isPending} />
          <Stat
            label="Sesiones con votaciones sin quórum"
            value={fmtInt(caidas.length)}
            hint={conDatos.length > 0 ? `${fmtPct(caidas.length / conDatos.length, 1)} del total` : undefined}
            loading={isPending}
          />
          <Stat label="Votaciones sin quórum" value={fmtInt(sinQuorum.data?.meta.total)} hint="según el acta de cada votación" loading={sinQuorum.isPending} />
        </div>
      </Card>
      <Card
        as="section"
        title="Presentes en el recinto, sesión por sesión"
        description={`Mediana y mínimo de presentes entre las votaciones nominales de cada sesión. La línea marca el quórum (${QUORUM}). Las sesiones sin quórum de la tabla de abajo son las que el acta registra así, no las que caen bajo la línea.`}
      >
        <TimeSeries
          series={series}
          loading={isPending}
          error={error}
          onRetry={() => void refetch()}
          height={340}
          yFormat={(v) => fmtInt(v)}
          xFormat={(x) => fmtDate(x)}
          referenceLines={[{ value: QUORUM, label: `Quórum (${QUORUM})` }]}
          ariaLabel="Presentes por sesión a lo largo del tiempo"
        />
      </Card>
      <Card as="section" padding="flush" title={`Sesiones con alguna votación registrada sin quórum (${fmtInt(caidas.length)})`}>
        <DataTable
          caption="Sesiones bajo el quórum"
          columns={colsCaidas}
          rows={data ? caidas : undefined}
          rowKey={(r) => `${r.periodo}-${r.reunionNo}`}
          loading={isPending}
          error={error}
          dense
          maxHeight="24rem"
          empty="Ningún acta registra falta de quórum en este recorte."
        />
      </Card>
      <Card
        as="section"
        padding="flush"
        title="Votaciones sin quórum"
        footer={
          sinQuorum.data && sinQuorum.data.meta.total > 0 ? (
            <Pagination page={sinQuorum.data.meta.page} pageSize={sinQuorum.data.meta.limit} total={sinQuorum.data.meta.total} onPageChange={setPage} itemsLabel="votaciones" />
          ) : undefined
        }
      >
        <DataTable
          caption="Votaciones sin quórum"
          columns={colsVot}
          rows={sinQuorum.data?.data}
          rowKey={(v) => v.id}
          loading={sinQuorum.isPending}
          fetching={sinQuorum.isFetching}
          error={sinQuorum.error}
          onRetry={() => void sinQuorum.refetch()}
          empty="No hay votaciones sin quórum en este recorte."
        />
      </Card>
      <MethodNote>
        <p>
          El quórum de la Cámara es de {QUORUM} diputados (más de la mitad de las 257 bancas). Los «presentes» de cada votación salen del acta oficial. Solo se cuentan las votaciones nominales: lo que pasa
          entre votaciones no queda registrado.
        </p>
      </MethodNote>
    </>
  )
}
