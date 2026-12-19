import { useMemo } from 'react'
import type { ProyectoResumen } from '@/shared/api/contracts'
import { fmtDate, fmtInt } from '@/shared/lib/format'
import { personName } from '@/shared/lib/names'
import { Badge, DataTable, PrefetchLink, Titulo, type Column, type DataTableProps } from '@/shared/ui'
import { TIPO_PROYECTO_LABEL } from '../tipos'

export type ProyectoColumna = 'expediente' | 'titulo' | 'fecha' | 'votaciones'

export interface ProyectosTableProps extends Omit<DataTableProps<ProyectoResumen>, 'columns' | 'rowKey'> {
  /** Subconjunto de columnas, en el orden de la tabla completa. Por defecto, todas. */
  columnas?: readonly ProyectoColumna[]
}

const COLUMNS: Column<ProyectoResumen>[] = [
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
          <Badge variant="outline">{TIPO_PROYECTO_LABEL[p.tipo] ?? p.tipo}</Badge>
          {p.leyNumero != null ? <Badge tone="ok">Ley {fmtInt(p.leyNumero)}</Badge> : null}
          {p.autor ? <span>{personName(p.autor)}</span> : null}
        </span>
      </span>
    ),
  },
  { id: 'fecha', header: 'Presentado', numeric: true, sortable: true, sortFirst: 'desc', cell: (p) => fmtDate(p.fecha), responsive: 'hidden sm:table-cell' },
  { id: 'votaciones', header: 'Votaciones', numeric: true, cell: (p) => (p.votaciones > 0 ? fmtInt(p.votaciones) : <span className="text-ink-subtle">—</span>) },
]

/** Expedientes con tipo, ley, autor y votaciones (tabla de /proyectos y versión corta de Inicio). */
export function ProyectosTable({ columnas, ...table }: ProyectosTableProps) {
  const columns = useMemo(() => (columnas ? COLUMNS.filter((c) => (columnas as readonly string[]).includes(c.id)) : COLUMNS), [columnas])
  return <DataTable {...table} columns={columns} rowKey={(p) => p.id} />
}
