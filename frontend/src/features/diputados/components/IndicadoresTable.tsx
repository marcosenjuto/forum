import { useMemo, type ReactNode } from 'react'
import type { PersonaListada, PersonaStatsEmbebidas } from '@/shared/api/contracts'
import { METRICAS } from '@/shared/domain/metricas'
import { fmtInt, fmtPct } from '@/shared/lib/format'
import { DataTable, MetricInfo, PersonaCell, type Column, type DataTableProps } from '@/shared/ui'
import { OrigenFlags } from './OrigenFlags'

export type IndicadorColumna = 'nombre' | 'asistencia' | 'presentismo' | 'ausencias' | 'lealtad' | 'rebeldias' | 'votaciones' | 'intervenciones' | 'palabras'

export interface IndicadoresTableProps extends Omit<DataTableProps<PersonaListada>, 'columns' | 'rowKey'> {
  /** Recorte por período legislativo: no hay asistencia oficial por sesión (solo por año). */
  porPeriodo?: boolean
  /** Subconjunto de columnas, en el orden de la tabla completa. Por defecto, todas. */
  columnas?: readonly IndicadorColumna[]
}

function indicadoresColumns(porPeriodo: boolean): Column<PersonaListada>[] {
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
}

/** Diputados con sus indicadores de un año o período (tabla de /diputados y versión corta de Inicio). */
export function IndicadoresTable({ porPeriodo = false, columnas, ...table }: IndicadoresTableProps) {
  const columns = useMemo(() => {
    const all = indicadoresColumns(porPeriodo)
    return columnas ? all.filter((c) => (columnas as readonly string[]).includes(c.id)) : all
  }, [porPeriodo, columnas])
  return <DataTable {...table} columns={columns} rowKey={(p) => p.id} />
}
