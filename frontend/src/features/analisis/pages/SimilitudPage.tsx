import { useMemo, useState } from 'react'
import { PageFilters } from '@/features/catalogo/components/PageFilters'
import { useBlocColor } from '@/shared/api/catalog'
import { Heatmap, type HeatmapCell, type HeatmapItem } from '@/shared/charts'
import { codecs, useFilters, useUrlParam } from '@/shared/filters'
import { fmtInt, fmtPct } from '@/shared/lib/format'
import { personName } from '@/shared/lib/names'
import { Card, FieldLabel, Segmented, Select } from '@/shared/ui'
import { useSimilitudPersonas, useTiempoAnalisis } from '../api/queries'
import { MethodNote } from '../components/MethodNote'
import { NotaPeriodo } from '../components/NotaPeriodo'
import { ParCoincidencia } from '../components/ParCoincidencia'
import { SIMILITUD_BLOQUES_DEFAULTS, SimilitudBloques } from '../components/SimilitudBloques'
import { findPar, paresToMatrix } from '../matrix'

const nivelCodec = codecs.enumOf(['bloques', 'diputados'] as const)
const MAX_PERSONAS = 150

export function SimilitudPage() {
  const { filters } = useFilters()
  const colorOf = useBlocColor()
  const { tiempo, ready, etiqueta } = useTiempoAnalisis()
  const [nivel, setNivel] = useUrlParam('nivel', nivelCodec, 'bloques')
  const [minComparables, setMinComparables] = useUrlParam('minComparables', codecs.int(1, 500), SIMILITUD_BLOQUES_DEFAULTS.minComparables)
  const [minMiembros, setMinMiembros] = useUrlParam('minMiembros', codecs.int(1, 100), SIMILITUD_BLOQUES_DEFAULTS.minMiembros)
  const [cell, setCell] = useState<HeatmapCell | null>(null)

  // La matriz de diputados crece al cuadrado: solo se pide para los bloques o distritos elegidos (la API la corta en 150).
  const hayRecorte = filters.bloqueId.length > 0 || filters.distritoId.length > 0
  const personas = useSimilitudPersonas({ ...tiempo, minComparables, bloqueId: filters.bloqueId, distritoId: filters.distritoId, max: MAX_PERSONAS }, ready && nivel === 'diputados' && hayRecorte)

  const view = useMemo(() => {
    const data = personas.data
    if (!data) return null
    const orden = [...data.personas].sort((a, b) => (a.bloque?.id ?? '').localeCompare(b.bloque?.id ?? '') || a.nombreCompleto.localeCompare(b.nombreCompleto, 'es'))
    const items: HeatmapItem[] = orden.map((p) => ({ id: p.id, label: personName(p.nombreCompleto), color: colorOf(p.bloque) }))
    return { items, values: paresToMatrix(orden.map((p) => p.id), data.pares), pares: data.pares, nombres: new Map(orden.map((p) => [p.id, personName(p.nombreCompleto)])) }
  }, [personas.data, colorOf])

  const par = cell && view ? findPar(view.pares, String(cell.row.id), String(cell.col.id)) : undefined

  return (
    <>
      <PageFilters fields={nivel === 'bloques' ? ['anio', 'periodo', 'bloque'] : ['anio', 'periodo', 'bloque', 'distrito']}>
        <div className="flex flex-col gap-1">
          <FieldLabel>Comparar</FieldLabel>
          <Segmented label="Nivel" value={nivel} onChange={(value) => setNivel(value)} options={[{ value: 'bloques', label: 'Bloques' }, { value: 'diputados', label: 'Diputados' }]} />
        </div>
        <Select
          label="Mínimo de votaciones comparables"
          className="w-56"
          value={minComparables}
          onChange={(v) => setMinComparables(v ?? SIMILITUD_BLOQUES_DEFAULTS.minComparables)}
          options={[10, 20, 30, 50, 100].map((n) => ({ value: n, label: `${n} o más` }))}
        />
        {nivel === 'bloques' ? (
          <Select
            label="Tamaño mínimo del bloque"
            className="w-48"
            value={minMiembros}
            onChange={(v) => setMinMiembros(v ?? SIMILITUD_BLOQUES_DEFAULTS.minMiembros)}
            options={[1, 2, 3, 5, 10].map((n) => ({ value: n, label: n === 1 ? 'Incluir monobloques' : `${n} miembros o más` }))}
          />
        ) : null}
      </PageFilters>

      {nivel === 'bloques' ? (
        <SimilitudBloques minComparables={minComparables} minMiembros={minMiembros} bloqueId={filters.bloqueId} />
      ) : (
        <Card
          as="section"
          title={`Coincidencia entre diputados, ${etiqueta}`}
          description="Cada celda: proporción de votaciones en las que ambos diputados votaron igual, entre las que los dos votaron. Ordenados por bloque."
        >
          {!hayRecorte ? (
            <p className="rounded-md bg-surface-2 px-4 py-6 text-center text-sm text-ink-muted">Elegí uno o más bloques (o un distrito) en los filtros para armar la matriz de diputados. Con toda la Cámara serían más de 30.000 pares.</p>
          ) : (
            <div className="flex flex-col gap-4">
              <NotaPeriodo data={personas.data} />
              {personas.data?.truncado ? (
                <p className="rounded-md bg-warn-soft px-3 py-2 text-sm text-warn" role="status">
                  El recorte tiene {fmtInt(personas.data.totalPersonas)} diputados; se muestran los primeros {MAX_PERSONAS}. Elegí menos bloques para verlos a todos.
                </p>
              ) : null}
              <Heatmap
                rows={view?.items ?? []}
                values={view?.values ?? []}
                order="cluster"
                loading={personas.isPending}
                error={personas.error}
                onRetry={() => void personas.refetch()}
                valueFormat={(v) => fmtPct(v)}
                scaleLabels={{ low: 'votan distinto', high: 'votan igual' }}
                onSelect={setCell}
                ariaLabel="Matriz de coincidencia entre diputados"
                emptyTitle="Sin pares comparables"
                emptyDescription="Nadie alcanza el mínimo de votaciones comparables en este recorte. Probá bajarlo."
              />
              {cell && cell.row.id !== cell.col.id ? <ParCoincidencia a={view?.nombres.get(String(cell.row.id))} b={view?.nombres.get(String(cell.col.id))} par={par} /> : null}
            </div>
          )}
        </Card>
      )}
      <MethodNote>
        <p>
          Solo cuentan las votaciones nominales en las que ambos votaron a favor, en contra o se abstuvieron; las ausencias no suman ni restan. Un índice alto no implica alianza: muchas votaciones son casi
          unánimes, por eso conviene mirar las diferencias entre celdas más que el valor absoluto.
        </p>
      </MethodNote>
    </>
  )
}
