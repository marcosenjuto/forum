import { useMemo, useState } from 'react'
import { useBlocColor } from '@/shared/api/catalog'
import { Heatmap, type HeatmapCell, type HeatmapItem } from '@/shared/charts'
import { fmtPct, normalizeText } from '@/shared/lib/format'
import { blocName, blocShort } from '@/shared/lib/names'
import { Card } from '@/shared/ui'
import { useSimilitudBloques, useTiempoAnalisis } from '../api/queries'
import { findPar, paresToMatrix } from '../matrix'
import { NotaPeriodo } from './NotaPeriodo'
import { ParCoincidencia } from './ParCoincidencia'
import { VotacionesDePar } from './VotacionesDePar'

/** Umbrales por defecto: pares con al menos 30 votaciones comparables, bloques de 3 miembros o más. */
export const SIMILITUD_BLOQUES_DEFAULTS = { minComparables: 30, minMiembros: 3 } as const

export interface SimilitudBloquesProps {
  minComparables?: number
  minMiembros?: number
  /** Recorte por bloque (con uno solo, la API devuelve ese bloque y todos los que tienen par con él). */
  bloqueId?: string[]
  /** Texto: solo quedan las filas y columnas de los bloques cuyo nombre lo contiene (sin distinguir mayúsculas ni acentos). */
  filtro?: string
  className?: string
}

/** Matriz bloque×bloque lista para el gráfico: filas con color de bloque, valores y nombres completos para el detalle. */
function useMatrizBloques({
  minComparables,
  minMiembros,
  bloqueId,
  filtro,
}: Required<Pick<SimilitudBloquesProps, 'minComparables' | 'minMiembros'>> & Pick<SimilitudBloquesProps, 'bloqueId' | 'filtro'>) {
  const colorOf = useBlocColor()
  const { tiempo, ready, etiqueta } = useTiempoAnalisis()
  const query = useSimilitudBloques({ ...tiempo, minComparables, minMiembros, bloqueId }, ready)
  const view = useMemo(() => {
    const data = query.data
    if (!data) return null
    // El filtro recorta la lista de bloques antes de armar la matriz: los pares de los que quedan afuera se ignoran.
    const t = normalizeText(filtro ?? '')
    const bloques = t ? data.bloques.filter((b) => normalizeText(`${blocName(b.nombre)} ${blocShort(b.nombre, 22)}`).includes(t)) : data.bloques
    const items: HeatmapItem[] = bloques.map((b) => ({ id: b.id, label: blocShort(b.nombre, 22), color: colorOf(b) }))
    const values = paresToMatrix(
      bloques.map((b) => b.id),
      data.pares,
    )
    return { items, values, anio: data.anio, pares: data.pares, filtrado: bloques.length < data.bloques.length, refs: new Map(bloques.map((b) => [b.id, b])) }
  }, [query.data, colorOf, filtro])
  return { query, view, etiqueta }
}

/**
 * Coincidencia entre bloques: qué tan seguido coincidió la posición mayoritaria de cada par de bloques.
 * El recorte temporal sale de los filtros de la URL (`anio` o `periodo`); sin filtro, el último año completo.
 * Al elegir una celda se listan abajo las votaciones que cuenta ese par, con cómo votó cada bloque.
 * En pantallas angostas la matriz conserva un ancho mínimo legible y se desplaza de costado.
 */
export function SimilitudBloques({
  minComparables = SIMILITUD_BLOQUES_DEFAULTS.minComparables,
  minMiembros = SIMILITUD_BLOQUES_DEFAULTS.minMiembros,
  bloqueId,
  filtro,
  className,
}: SimilitudBloquesProps) {
  const { query, view, etiqueta } = useMatrizBloques({ minComparables, minMiembros, bloqueId, filtro })
  const [cell, setCell] = useState<HeatmapCell | null>(null)
  // Una celda de un bloque que el filtro sacó deja de mostrarse.
  const a = cell ? view?.refs.get(String(cell.row.id)) : undefined
  const b = cell ? view?.refs.get(String(cell.col.id)) : undefined
  const elegido = view && a && b && a.id !== b.id ? { a, b, anio: view.anio, par: findPar(view.pares, a.id, b.id) } : null
  const sinCoincidencias = view?.filtrado === true && view.items.length === 0

  return (
    <Card
      as="section"
      className={className}
      title={`Coincidencia entre bloques, ${etiqueta}`}
      description="Cada celda: proporción de votaciones en las que la posición mayoritaria de ambos bloques coincidió. Tocá una celda para ver esas votaciones."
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
            emptyTitle={sinCoincidencias ? 'Ningún bloque coincide con esa búsqueda' : 'Sin pares comparables'}
            emptyDescription={sinCoincidencias ? 'Probá con otra parte del nombre del bloque.' : 'Nadie alcanza el mínimo de votaciones comparables en este recorte. Probá bajarlo.'}
          />
        </div>
        {elegido ? (
          <div className="flex flex-col gap-3">
            <ParCoincidencia a={blocName(elegido.a.nombre)} b={blocName(elegido.b.nombre)} par={elegido.par} />
            {elegido.par ? <VotacionesDePar key={`${elegido.anio}|${elegido.a.id}|${elegido.b.id}`} a={elegido.a} b={elegido.b} anio={elegido.anio} par={elegido.par} /> : null}
          </div>
        ) : null}
      </div>
    </Card>
  )
}
