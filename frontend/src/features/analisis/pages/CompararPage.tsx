import { useMemo } from 'react'
import { PageFilters } from '@/features/catalogo/components/PageFilters'
import type { DiferenciaVoto } from '@/shared/api/contracts'
import { Heatmap, type HeatmapItem } from '@/shared/charts'
import { codecs, filtersToQuery, useFilters, useUrlParam } from '@/shared/filters'
import { fmtDateTime, fmtInt, fmtPct } from '@/shared/lib/format'
import { personName } from '@/shared/lib/names'
import { Card, DataTable, EmptyState, PrefetchLink, Select, VoteBadge, type Column, Titulo } from '@/shared/ui'
import { useComparacion } from '../api/queries'
import { MethodNote } from '../components/MethodNote'
import { findPar, paresToMatrix } from '../matrix'

const MAX = 5

export function CompararPage() {
  const { filters } = useFilters()
  const ids = filters.personaId.slice(0, MAX)
  const [parKey, setParKey] = useUrlParam('par', codecs.string, '')
  const { data, isPending, isFetching, error, refetch } = useComparacion(
    { personaId: ids, ...filtersToQuery(filters, ['anio', 'periodo', 'desde', 'hasta']), limitDiferencias: 200 },
    ids.length >= 2,
  )

  const nombres = useMemo(() => new Map((data?.personas ?? []).map((p) => [p.id, personName(p.nombreCompleto)])), [data])
  const items = useMemo<HeatmapItem[]>(() => (data?.personas ?? []).map((p) => ({ id: p.id, label: personName(p.nombreCompleto) })), [data])
  const values = useMemo(
    () =>
      paresToMatrix(
        (data?.personas ?? []).map((p) => p.id),
        data?.pares ?? [],
      ),
    [data],
  )
  const opcionesPar = useMemo(() => (data?.pares ?? []).map((p) => ({ value: `${p.a}~${p.b}`, label: `${nombres.get(p.a)} / ${nombres.get(p.b)}` })), [data, nombres])
  const par = useMemo(() => {
    const [a, b] = parKey.split('~')
    return (a && b ? findPar(data?.pares ?? [], a, b) : undefined) ?? data?.pares[0]
  }, [data, parKey])

  const columns = useMemo<Column<DiferenciaVoto>[]>(
    () => [
      { id: 'fecha', header: 'Fecha', numeric: true, width: '9.5rem', cell: (d) => <span className="whitespace-nowrap">{fmtDateTime(d.fechaHora)}</span> },
      {
        id: 'titulo',
        header: 'Votación',
        cell: (d) => (
          <PrefetchLink to={`/votaciones/${d.votacionId}`} className="line-clamp-2 rounded-sm font-medium text-ink hover:underline">
            <Titulo texto={d.titulo} />
          </PrefetchLink>
        ),
      },
      { id: 'a', header: par ? (nombres.get(par.a) ?? 'A') : 'A', cell: (d) => <VoteBadge voto={d.votoA} /> },
      { id: 'b', header: par ? (nombres.get(par.b) ?? 'B') : 'B', cell: (d) => <VoteBadge voto={d.votoB} /> },
    ],
    [par, nombres],
  )

  return (
    <>
      <PageFilters fields={['persona', 'anio', 'periodo', 'fechas']} />
      {filters.personaId.length > MAX ? (
        <p className="rounded-md bg-warn-soft px-3 py-2 text-sm text-warn" role="status">
          Se comparan hasta {MAX} diputados a la vez: se usan los primeros {MAX} de la selección.
        </p>
      ) : null}
      {ids.length < 2 ? (
        <Card as="section">
          <EmptyState
            title="Elegí entre 2 y 5 diputados"
            description="Buscalos por apellido en el filtro «Diputado/a». Vas a ver en cuántas votaciones coincidieron y en cuáles votaron distinto."
          />
        </Card>
      ) : (
        <>
          <Card
            as="section"
            title="Coincidencia entre cada par"
            description="Proporción de votaciones en las que votaron igual, entre aquellas en las que ambos votaron (las ausencias no cuentan)."
          >
            <div className="grid gap-6 lg:grid-cols-2">
              <Heatmap
                rows={items}
                values={values}
                order="original"
                loading={isPending}
                error={error}
                onRetry={() => void refetch()}
                valueFormat={(v) => fmtPct(v)}
                scaleLabels={{ low: 'votan distinto', high: 'votan igual' }}
                onSelect={(cell) => {
                  if (cell.row.id !== cell.col.id) setParKey(`${cell.row.id}~${cell.col.id}`)
                }}
                maxCell={72}
                ariaLabel="Matriz de coincidencia entre los diputados elegidos"
              />
              <ul className="flex flex-col divide-y divide-line text-sm">
                {(data?.pares ?? []).map((p) => (
                  <li key={`${p.a}~${p.b}`} className="flex flex-col gap-0.5 py-2.5">
                    <span className="font-medium text-ink">
                      {nombres.get(p.a)} y {nombres.get(p.b)}
                    </span>
                    <span className="num text-ink-muted">
                      {p.indice != null ? <strong className="text-ink">{fmtPct(p.indice, 1)}</strong> : 'sin votaciones comparables'} · {fmtInt(p.coincidencias)} coincidencias en {fmtInt(p.comparables)}{' '}
                      comparables · {fmtInt(p.enComun)} votaciones en común · {fmtInt(p.diferenciasTotal)} diferencias
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
          <Card
            as="section"
            padding="flush"
            title="Votaciones en las que votaron distinto"
            description={
              par
                ? `${fmtInt(par.diferenciasTotal)} diferencias entre ${nombres.get(par.a)} y ${nombres.get(par.b)}${par.diferenciasTotal > par.diferencias.length ? ` (se muestran ${fmtInt(par.diferencias.length)})` : ''}.`
                : undefined
            }
            actions={
              opcionesPar.length > 1 ? (
                <Select label="Par" hideLabel className="w-72" value={par ? `${par.a}~${par.b}` : null} onChange={(v) => setParKey(v ?? '')} options={opcionesPar} />
              ) : undefined
            }
          >
            <DataTable
              caption="Diferencias de voto"
              columns={columns}
              rows={data ? (par?.diferencias ?? []) : undefined}
              rowKey={(d) => d.votacionId}
              loading={isPending}
              fetching={isFetching}
              error={error}
              onRetry={() => void refetch()}
              dense
              maxHeight="34rem"
              empty="Votaron igual en todas las votaciones comparables de este recorte."
            />
          </Card>
        </>
      )}
      <MethodNote>
        <p>
          «En común» son las votaciones en las que ambos tenían banca; «comparables», aquellas en las que los dos votaron a favor, en contra o se abstuvieron. El índice es coincidencias sobre comparables. Usá
          los filtros de año o fechas para acotar la comparación a una etapa.
        </p>
      </MethodNote>
    </>
  )
}
