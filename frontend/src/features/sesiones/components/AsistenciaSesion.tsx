import { useMemo } from 'react'
import type { AsistenciaDiarioFila, AsistenciaPersona } from '@/shared/api/contracts'
import { codecs, usePageParam, useUrlParam } from '@/shared/filters'
import { fmtInt, fmtPct } from '@/shared/lib/format'
import { Badge, BlocChip, Card, DataTable, EmptyState, Pagination, PersonaCell, SearchInput, Select, type Column, type SortState } from '@/shared/ui'
import { useReunionAsistencia, useReunionAsistenciaDiario } from '../api/queries'
import { estadoLabel } from '../estados'

export interface AsistenciaSesionProps {
  reunionId: string
  /** Nómina del diario contada por estado. */
  resumen: ReadonlyArray<{ estado: string; personas: number }>
  conDiario: boolean
}

/** Quién estuvo: la nómina oficial del Diario de Sesiones y la presencia calculada desde las votaciones. */
export function AsistenciaSesion({ reunionId, resumen, conDiario }: AsistenciaSesionProps) {
  const [estado, setEstado] = useUrlParam('estado', codecs.string, '')
  const [q, setQ] = useUrlParam('q', codecs.string, '')
  const [page, setPage] = usePageParam()
  const [sort, setSort] = useUrlParam<SortState>('orden', codecs.sort, { id: 'ausentes', dir: 'desc' })
  const diario = useReunionAsistenciaDiario(reunionId, { estado: estado || undefined, q: q.length >= 2 ? q : undefined, limit: 300 }, conDiario)
  const derivada = useReunionAsistencia(reunionId, { q: q.length >= 2 ? q : undefined, sort: sort.id, order: sort.dir, page, limit: 25 })

  const colsDiario = useMemo<Column<AsistenciaDiarioFila>[]>(
    () => [
      { id: 'persona', header: 'Diputado/a', cell: (f) => <PersonaCell persona={f.persona} fallback={f.nombreImpreso} avatar={false} /> },
      { id: 'estado', header: 'Situación', cell: (f) => <Badge tone={f.estado === 'PRESENTE' ? 'ok' : 'neutral'}>{estadoLabel(f.estado)}</Badge> },
      { id: 'impreso', header: 'Como figura en el diario', cell: (f) => <span className="text-xs text-ink-muted">{f.categoriaImpresa ?? '—'}</span>, responsive: 'hidden md:table-cell' },
    ],
    [],
  )
  const colsDerivada = useMemo<Column<AsistenciaPersona>[]>(
    () => [
      { id: 'nombre', header: 'Diputado/a', sortable: true, cell: (a) => <PersonaCell persona={a.persona} distrito={a.distrito} /> },
      { id: 'bloque', header: 'Bloque', sortable: true, cell: (a) => <BlocChip bloque={a.bloque} size="sm" short />, responsive: 'hidden sm:table-cell' },
      { id: 'presentes', header: 'Votaciones presentes', numeric: true, cell: (a) => `${fmtInt(a.presentes)} / ${fmtInt(a.votaciones)}` },
      { id: 'ausentes', header: 'Ausencias', numeric: true, sortable: true, sortFirst: 'desc', cell: (a) => fmtInt(a.ausentes) },
      { id: 'presencia', header: 'Presencia', numeric: true, sortable: true, sortFirst: 'desc', cell: (a) => fmtPct(a.presencia, 1) },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-4">
      <SearchInput label="Buscar diputado/a" value={q} onChange={(value) => setQ(value, { replace: true })} placeholder="Apellido…" className="w-full sm:w-72" />
      <Card
        as="section"
        padding="flush"
        title="Nómina oficial del Diario de Sesiones"
        description="Lo que publica el diario. Muchos diarios solo listan a los ausentes y a quienes tienen licencia: quien no figura no está necesariamente ausente."
        actions={
          conDiario ? (
            <Select label="Situación" hideLabel className="w-56" placeholder="Todas las situaciones" value={estado || null} onChange={(v) => setEstado(v ?? '')} options={resumen.map((r) => ({ value: r.estado, label: `${estadoLabel(r.estado)} (${fmtInt(r.personas)})` }))} />
          ) : undefined
        }
      >
        {conDiario ? (
          <DataTable caption="Nómina del diario" columns={colsDiario} rows={diario.data?.data} rowKey={(f) => `${f.persona?.id ?? f.nombreImpreso}-${f.estado}`} loading={diario.isPending} fetching={diario.isFetching} error={diario.error} onRetry={() => void diario.refetch()} dense maxHeight="26rem" empty="El diario no lista a nadie en esa situación." />
        ) : (
          <EmptyState compact title="Sin diario procesado" description="No tenemos la nómina oficial de esta reunión. Abajo está la presencia calculada desde las votaciones." />
        )}
      </Card>
      <Card
        as="section"
        padding="flush"
        title="Presencia en las votaciones de la sesión"
        description="Calculada desde las actas: en cuántas votaciones nominales de esta reunión figura cada diputado sin estar AUSENTE."
        footer={derivada.data ? <Pagination page={derivada.data.meta.page} pageSize={derivada.data.meta.limit} total={derivada.data.meta.total} onPageChange={setPage} itemsLabel="diputados" /> : undefined}
      >
        <DataTable caption="Presencia por votaciones" columns={colsDerivada} rows={derivada.data?.data} rowKey={(a) => a.persona.id} sort={sort} onSortChange={setSort} loading={derivada.isPending} fetching={derivada.isFetching} error={derivada.error} onRetry={() => void derivada.refetch()} dense empty="Sin votaciones nominales en esta reunión." />
      </Card>
    </div>
  )
}
