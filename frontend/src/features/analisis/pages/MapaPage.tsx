import { Pause, Play } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { PageFilters } from '@/features/catalogo/components/PageFilters'
import { useAnios, useBloquesCatalogo } from '@/shared/api/catalog'
import { Scatter, type ScatterId, type ScatterPoint } from '@/shared/charts'
import { codecs, useFilters, useUrlParam } from '@/shared/filters'
import { fmtInt, fmtPct } from '@/shared/lib/format'
import { blocName, blocShort, personName } from '@/shared/lib/names'
import { blocColor } from '@/shared/lib/palette'
import { Button, Card, FieldLabel, MultiSelect, Segmented, Stat } from '@/shared/ui'
import { useMapa } from '../api/queries'
import { MethodNote } from '../components/MethodNote'
import { NotaPeriodo } from '../components/NotaPeriodo'

const colorCodec = codecs.enumOf(['familia', 'bloque'] as const)
const FRAME_MS = 1800

export function MapaPage() {
  const { filters, setFilters } = useFilters()
  const { anios, anioDefault } = useAnios()
  const catalogo = useBloquesCatalogo()
  const [colorPor, setColorPor] = useUrlParam('color', colorCodec, 'familia')
  const [resaltados, setResaltados] = useUrlParam<string[]>('resaltar', codecs.idArray, [])
  const [playing, setPlaying] = useState(false)
  const anio = filters.anio ?? anioDefault
  const ordenados = useMemo(() => [...anios].sort((a, b) => a - b), [anios])
  const { data, isPending, isFetching, error, refetch } = useMapa({ anio, bloqueId: filters.bloqueId, distritoId: filters.distritoId }, anio !== undefined)

  // Animación: avanza un año cuando el anterior ya cargó; se detiene al llegar al último.
  useEffect(() => {
    if (!playing || isFetching || anio === undefined) return
    const index = ordenados.indexOf(anio)
    if (index < 0 || index >= ordenados.length - 1) {
      setPlaying(false)
      return
    }
    const timer = window.setTimeout(() => setFilters({ anio: ordenados[index + 1] }, { replace: true }), FRAME_MS)
    return () => window.clearTimeout(timer)
  }, [playing, isFetching, anio, ordenados, setFilters])

  const familias = useMemo(() => new Map((catalogo.data ?? []).map((b) => [b.id, b.familia])), [catalogo.data])
  const { points, legend } = useMemo(() => {
    const conteo = new Map<string, { label: string; color: string; n: number }>()
    const pts: ScatterPoint[] = (data?.puntos ?? []).map((p) => {
      const familia = p.bloque ? (familias.get(p.bloque.id) ?? null) : null
      const usaFamilia = colorPor === 'familia' && familia !== null
      const color = blocColor(p.bloque?.id, p.bloque?.nombre, colorPor === 'familia' ? familia : null)
      const group = usaFamilia ? `f:${familia}` : (p.bloque?.id ?? 'sin-bloque')
      const label = usaFamilia ? familia : blocShort(p.bloque?.nombre, 24) || 'Sin bloque'
      const prev = conteo.get(group)
      if (prev) prev.n += 1
      else conteo.set(group, { label, color, n: 1 })
      return {
        id: p.persona.id,
        x: p.x,
        y: p.y,
        label: personName(p.persona.nombreCompleto),
        sublabel: [blocName(p.bloque?.nombre), p.distrito?.nombre].filter(Boolean).join(' · '),
        color,
        group,
      }
    })
    const items = [...conteo.entries()]
      .sort((a, b) => b[1].n - a[1].n)
      .slice(0, 12)
      .map(([key, g]) => ({ key, label: g.label, color: g.color, value: fmtInt(g.n) }))
    return { points: pts, legend: items }
  }, [data, familias, colorPor])

  // Un diputado resaltado puede no tener banca el año que se está viendo: en ese caso no se atenúa el resto.
  const presentes = useMemo(() => {
    const ids = new Set(points.map((p) => String(p.id)))
    return resaltados.filter((id) => ids.has(id))
  }, [points, resaltados])
  const ausentes = resaltados.length - presentes.length

  const opciones = useMemo(() => points.map((p) => ({ value: String(p.id), label: p.label, hint: p.sublabel, color: p.color })), [points])
  const nombreAncla = (id: string | null | undefined) => blocName(catalogo.data?.find((b) => b.id === id)?.nombre) || id || null

  return (
    <>
      <PageFilters fields={['bloque', 'distrito']}>
        <MultiSelect<string>
          label="Buscar y resaltar diputados"
          searchPlaceholder="Apellido…"
          className="w-64"
          options={opciones}
          value={resaltados}
          onChange={(ids) => setResaltados(ids, { replace: true })}
        />
        <div className="flex flex-col gap-1">
          <FieldLabel>Color</FieldLabel>
          <Segmented
            label="Colorear por"
            value={colorPor}
            onChange={(value) => setColorPor(value)}
            options={[
              { value: 'familia', label: 'Familia política' },
              { value: 'bloque', label: 'Bloque' },
            ]}
          />
        </div>
      </PageFilters>

      <Card as="section">
        <div className="flex flex-wrap items-center gap-4">
          <Button
            variant={playing ? 'secondary' : 'primary'}
            onClick={() => {
              // Si ya está en el último año, la animación arranca desde el primero.
              if (!playing && anio === ordenados.at(-1) && ordenados[0] !== undefined) setFilters({ anio: ordenados[0] }, { replace: true })
              setPlaying((value) => !value)
            }}
            leadingIcon={playing ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
          >
            {playing ? 'Pausar' : 'Reproducir años'}
          </Button>
          <label className="flex min-w-56 flex-1 flex-col gap-1">
            <span className="flex items-baseline justify-between text-sm text-ink-muted">
              <span>Año</span>
              <span className="num font-serif text-2xl font-semibold text-ink" aria-live="polite">
                {anio ?? '…'}
              </span>
            </span>
            <input
              type="range"
              min={ordenados[0] ?? 0}
              max={ordenados.at(-1) ?? 0}
              step={1}
              value={anio ?? ordenados.at(-1) ?? 0}
              disabled={ordenados.length === 0}
              onChange={(event) => {
                setPlaying(false)
                setFilters({ anio: Number(event.target.value) }, { replace: true })
              }}
              className="w-full accent-(--accent)"
              aria-label="Año del mapa"
            />
            <span className="num flex justify-between text-xs text-ink-subtle">
              <span>{ordenados[0]}</span>
              <span>{ordenados.at(-1)}</span>
            </span>
          </label>
        </div>
      </Card>

      <Card
        as="section"
        title={`Mapa político de ${anio ?? '…'}`}
        description="Cada punto es un diputado. Los que votaron parecido quedan cerca; los que votaron distinto, lejos. Arrastrá para seleccionar una zona."
      >
        <div className="flex flex-col gap-5">
          <NotaPeriodo data={data} />
          {ausentes > 0 && !isPending ? (
            <p className="rounded-md bg-surface-2 px-3 py-2 text-sm text-ink-muted" role="status">
              {ausentes === 1 ? 'Un diputado resaltado no tiene' : `${ausentes} diputados resaltados no tienen`} votaciones en {anio}: probá con otro año.
            </p>
          ) : null}
          <Scatter
            points={points}
            legend={legend}
            loading={isPending}
            error={error}
            onRetry={() => void refetch()}
            highlighted={presentes as ScatterId[]}
            selected={presentes as ScatterId[]}
            onSelectedChange={(ids) => setResaltados(ids.map(String), { replace: true })}
            height={520}
            xLabel={`Eje 1 · explica ${fmtPct(data?.varianzaX, 1)} de las diferencias de voto`}
            yLabel={`Eje 2 · ${fmtPct(data?.varianzaY, 1)}`}
            ariaLabel={`Mapa político de ${anio}: posición de cada diputado según cómo votó`}
            emptyTitle="Sin datos para este año"
            emptyDescription="No hay suficientes votaciones nominales para ubicar a los diputados de este recorte."
          />
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-4 md:grid-cols-4">
            <Stat label="Diputados ubicados" value={fmtInt(data?.puntos.length)} />
            <Stat label="Varianza explicada" value={fmtPct(data?.varianzaExplicada, 1)} hint="por los dos ejes juntos" />
            <Stat label="Eje 1" value={fmtPct(data?.varianzaX, 1)} hint={data?.anclaX ? `orientado por ${nombreAncla(data.anclaX)}` : undefined} />
            <Stat label="Eje 2" value={fmtPct(data?.varianzaY, 1)} hint={data?.anclaY ? `orientado por ${nombreAncla(data.anclaY)}` : undefined} />
          </div>
        </div>
      </Card>
      <MethodNote>
        <p>
          <strong className="text-ink">Los ejes no son etiquetas ideológicas.</strong> No significan «izquierda–derecha» ni «oficialismo–oposición»: son las dos direcciones que mejor resumen las diferencias de
          voto de ese año (componentes principales sobre las votaciones nominales). Qué separa cada eje cambia de un año a otro.
        </p>
        <p>
          La varianza explicada dice cuánta de la diferencia real entre diputados cabe en el dibujo: si es baja, el mapa simplifica mucho. Para que los años se puedan comparar a la vista, cada eje se orienta
          siempre igual respecto de un bloque de referencia; eso fija el sentido del eje, no su significado.
        </p>
      </MethodNote>
    </>
  )
}
