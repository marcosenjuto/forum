import { useMemo, useState } from 'react'
import { useBlocColor } from '@/shared/api/catalog'
import { Heatmap, type HeatmapCell, type HeatmapItem } from '@/shared/charts'
import { fmtPct } from '@/shared/lib/format'
import { blocName, blocShort } from '@/shared/lib/names'
import { Card } from '@/shared/ui'
import { useSimilitudBloques, useTiempoAnalisis } from '../api/queries'
import { findPar, paresToMatrix } from '../matrix'
import { NotaPeriodo } from './NotaPeriodo'
import { ParCoincidencia } from './ParCoincidencia'

/** Umbrales por defecto: pares con al menos 30 votaciones comparables, bloques de 3 miembros o más. */
export const SIMILITUD_BLOQUES_DEFAULTS = { minComparables: 30, minMiembros: 3 } as const

export interface SimilitudBloquesProps {
  minComparables?: number
  minMiembros?: number
  /** Recorte por bloque (con uno solo, la API devuelve ese bloque y todos los que tienen par con él). */
  bloqueId?: string[]
  className?: string
}

/** Matriz bloque×bloque lista para el gráfico: filas con color de bloque, valores y nombres completos para el detalle. */
function useMatrizBloques({ minComparables, minMiembros, bloqueId }: Required<Pick<SimilitudBloquesProps, 'minComparables' | 'minMiembros'>> & Pick<SimilitudBloquesProps, 'bloqueId'>) {
  const colorOf = useBlocColor()
  const { tiempo, ready, etiqueta } = useTiempoAnalisis()
  const query = useSimilitudBloques({ ...tiempo, minComparables, minMiembros, bloqueId }, ready)
  const view = useMemo(() => {
    const data = query.data
    if (!data) return null
    const items: HeatmapItem[] = data.bloques.map((b) => ({ id: b.id, label: blocShort(b.nombre, 22), color: colorOf(b) }))
    const values = paresToMatrix(
      data.bloques.map((b) => b.id),
      data.pares,
    )
    return { items, values, pares: data.pares, nombres: new Map(data.bloques.map((b) => [b.id, blocName(b.nombre)])) }
  }, [query.data, colorOf])
  return { query, view, etiqueta }
}

/**
 * Coincidencia entre bloques: qué tan seguido coincidió la posición mayoritaria de cada par de bloques.
 * El recorte temporal sale de los filtros de la URL (`anio` o `periodo`); sin filtro, el último año completo.
 * En pantallas angostas la matriz conserva un ancho mínimo legible y se desplaza de costado.
 */
export function SimilitudBloques({
  minComparables = SIMILITUD_BLOQUES_DEFAULTS.minComparables,
  minMiembros = SIMILITUD_BLOQUES_DEFAULTS.minMiembros,
  bloqueId,
  className,
}: SimilitudBloquesProps) {
  const { query, view, etiqueta } = useMatrizBloques({ minComparables, minMiembros, bloqueId })
  const [cell, setCell] = useState<HeatmapCell | null>(null)
  const par = cell && view ? findPar(view.pares, String(cell.row.id), String(cell.col.id)) : undefined

  return (
    <Card
      as="section"
      className={className}
      title={`Coincidencia entre bloques, ${etiqueta}`}
      description="Cada celda: proporción de votaciones en las que la posición mayoritaria de ambos bloques coincidió. Pasá el cursor o tocá una celda para ver el detalle."
    >
      <div className="flex flex-col gap-4">
        <NotaPeriodo data={query.data} />
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <Heatmap
            className="min-w-[34rem]"
            rows={view?.items ?? []}
            values={view?.values ?? []}
            order="cluster"
            loading={query.isPending}
            error={query.error}
            onRetry={() => void query.refetch()}
            valueFormat={(v) => fmtPct(v)}
            scaleLabels={{ low: 'votan distinto', high: 'votan igual' }}
            onSelect={setCell}
            ariaLabel="Matriz de coincidencia entre bloques"
            emptyTitle="Sin pares comparables"
            emptyDescription="Nadie alcanza el mínimo de votaciones comparables en este recorte. Probá bajarlo."
          />
        </div>
        {cell && cell.row.id !== cell.col.id ? <ParCoincidencia a={view?.nombres.get(String(cell.row.id))} b={view?.nombres.get(String(cell.col.id))} par={par} /> : null}
      </div>
    </Card>
  )
}
