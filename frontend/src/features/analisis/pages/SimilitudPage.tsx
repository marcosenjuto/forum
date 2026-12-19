import { useMemo, useState } from 'react'
import { PageFilters } from '@/features/catalogo/components/PageFilters'
import { useBlocColor } from '@/shared/api/catalog'
import { Heatmap, type HeatmapCell, type HeatmapItem } from '@/shared/charts'
import { codecs, useFilters, useUrlParam } from '@/shared/filters'
import { fmtInt, fmtPct } from '@/shared/lib/format'
import { blocName, blocShort, personName } from '@/shared/lib/names'
import { Card, FieldLabel, Segmented, Select } from '@/shared/ui'
import { useSimilitudBloques, useSimilitudPersonas, useTiempoAnalisis } from '../api/queries'
import { MethodNote } from '../components/MethodNote'
import { NotaPeriodo } from '../components/NotaPeriodo'
import { findPar, paresToMatrix } from '../matrix'

const nivelCodec = codecs.enumOf(['bloques', 'diputados'] as const)
const MAX_PERSONAS = 150

export function SimilitudPage() {
  const { filters } = useFilters()
  const colorOf = useBlocColor()
  const { tiempo, ready, etiqueta } = useTiempoAnalisis()
  const [nivel, setNivel] = useUrlParam('nivel', nivelCodec, 'bloques')
  const [minComparables, setMinComparables] = useUrlParam('minComparables', codecs.int(1, 500), 30)
  const [minMiembros, setMinMiembros] = useUrlParam('minMiembros', codecs.int(1, 100), 3)
  const [cell, setCell] = useState<HeatmapCell | null>(null)

  const bloques = useSimilitudBloques({ ...tiempo, minComparables, minMiembros, bloqueId: filters.bloqueId }, ready && nivel === 'bloques')
  // La matriz de diputados crece al cuadrado: solo se pide para los bloques o distritos elegidos (la API la corta en 150).
  const hayRecorte = filters.bloqueId.length > 0 || filters.distritoId.length > 0
  const personas = useSimilitudPersonas({ ...tiempo, minComparables, bloqueId: filters.bloqueId, distritoId: filters.distritoId, max: MAX_PERSONAS }, ready && nivel === 'diputados' && hayRecorte)

  const view = useMemo(() => {
    if (nivel === 'bloques') {
      const data = bloques.data
      if (!data) return null
      const items: HeatmapItem[] = data.bloques.map((b) => ({ id: b.id, label: blocShort(b.nombre, 22), color: colorOf(b) }))
      return { items, values: paresToMatrix(data.bloques.map((b) => b.id), data.pares), pares: data.pares, nombres: new Map(data.bloques.map((b) => [b.id, blocName(b.nombre)])) }
    }
    const data = personas.data
    if (!data) return null
    const orden = [...data.personas].sort((a, b) => (a.bloque?.id ?? '').localeCompare(b.bloque?.id ?? '') || a.nombreCompleto.localeCompare(b.nombreCompleto, 'es'))
    const items: HeatmapItem[] = orden.map((p) => ({ id: p.id, label: personName(p.nombreCompleto), color: colorOf(p.bloque) }))
    return { items, values: paresToMatrix(orden.map((p) => p.id), data.pares), pares: data.pares, nombres: new Map(orden.map((p) => [p.id, personName(p.nombreCompleto)])) }
  }, [nivel, bloques.data, personas.data, colorOf])

  const query = nivel === 'bloques' ? bloques : personas
  const par = cell && view ? findPar(view.pares, String(cell.row.id), String(cell.col.id)) : undefined

  return (
    <>
      <PageFilters fields={nivel === 'bloques' ? ['anio', 'periodo', 'bloque'] : ['anio', 'periodo', 'bloque', 'distrito']}>
        <div className="flex flex-col gap-1">
          <FieldLabel>Comparar</FieldLabel>
          <Segmented label="Nivel" value={nivel} onChange={(value) => setNivel(value)} options={[{ value: 'bloques', label: 'Bloques' }, { value: 'diputados', label: 'Diputados' }]} />
        </div>
        <Select label="Mínimo de votaciones comparables" className="w-56" value={minComparables} onChange={(v) => setMinComparables(v ?? 30)} options={[10, 20, 30, 50, 100].map((n) => ({ value: n, label: `${n} o más` }))} />
        {nivel === 'bloques' ? (
          <Select label="Tamaño mínimo del bloque" className="w-48" value={minMiembros} onChange={(v) => setMinMiembros(v ?? 3)} options={[1, 2, 3, 5, 10].map((n) => ({ value: n, label: n === 1 ? 'Incluir monobloques' : `${n} miembros o más` }))} />
        ) : null}
      </PageFilters>

      <Card
        as="section"
        title={nivel === 'bloques' ? `Coincidencia entre bloques, ${etiqueta}` : `Coincidencia entre diputados, ${etiqueta}`}
        description={
          nivel === 'bloques'
            ? 'Cada celda: proporción de votaciones en las que la posición mayoritaria de ambos bloques coincidió. La escala de color está en la leyenda. Tocá una celda para ver el detalle.'
            : 'Cada celda: proporción de votaciones en las que ambos diputados votaron igual, entre las que los dos votaron. Ordenados por bloque.'
        }
      >
        {nivel === 'diputados' && !hayRecorte ? (
          <p className="rounded-md bg-surface-2 px-4 py-6 text-center text-sm text-ink-muted">Elegí uno o más bloques (o un distrito) en los filtros para armar la matriz de diputados. Con toda la Cámara serían más de 30.000 pares.</p>
        ) : (
          <div className="flex flex-col gap-4">
            <NotaPeriodo data={query.data} />
            {personas.data?.truncado && nivel === 'diputados' ? (
              <p className="rounded-md bg-warn-soft px-3 py-2 text-sm text-warn" role="status">
                El recorte tiene {fmtInt(personas.data.totalPersonas)} diputados; se muestran los primeros {MAX_PERSONAS}. Elegí menos bloques para verlos a todos.
              </p>
            ) : null}
            <Heatmap
              rows={view?.items ?? []}
              values={view?.values ?? []}
              order="cluster"
              loading={query.isPending}
              error={query.error}
              onRetry={() => void query.refetch()}
              valueFormat={(v) => fmtPct(v)}
              scaleLabels={{ low: 'votan distinto', high: 'votan igual' }}
              onSelect={setCell}
              ariaLabel={nivel === 'bloques' ? 'Matriz de coincidencia entre bloques' : 'Matriz de coincidencia entre diputados'}
              emptyTitle="Sin pares comparables"
              emptyDescription="Nadie alcanza el mínimo de votaciones comparables en este recorte. Probá bajarlo."
            />
            {cell && cell.row.id !== cell.col.id ? (
              <p className="rounded-md border border-line bg-surface-2 px-4 py-3 text-sm text-ink" role="status">
                <strong>{view?.nombres.get(String(cell.row.id))}</strong> y <strong>{view?.nombres.get(String(cell.col.id))}</strong>:{' '}
                {par ? (
                  <>
                    coincidieron en <span className="num font-semibold">{fmtInt(par.coincidencias)}</span> de <span className="num font-semibold">{fmtInt(par.comparables)}</span> votaciones comparables (
                    {fmtPct(par.indice, 1)}).
                  </>
                ) : (
                  'no alcanzan el mínimo de votaciones comparables.'
                )}
              </p>
            ) : null}
          </div>
        )}
      </Card>
      <MethodNote>
        <p>
          Solo cuentan las votaciones nominales en las que ambos votaron a favor, en contra o se abstuvieron; las ausencias no suman ni restan. Un índice alto no implica alianza: muchas votaciones son casi
          unánimes, por eso conviene mirar las diferencias entre celdas más que el valor absoluto.
        </p>
      </MethodNote>
    </>
  )
}
