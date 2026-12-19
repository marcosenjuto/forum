import { useMemo } from 'react'
import { useAnios, useBlocColor } from '@/shared/api/catalog'
import type { BloqueDetalle, BloqueMiembro, CohesionPunto, RankingFila } from '@/shared/api/contracts'
import { useApiPage } from '@/shared/api/hooks'
import { RankedBars, StackedShareBar, TimeSeries } from '@/shared/charts'
import { METRICAS } from '@/shared/domain/metricas'
import { conteoSegments } from '@/shared/domain/votes'
import { codecs, usePageParam, useUrlParam } from '@/shared/filters'
import { isApiError } from '@/shared/lib/api'
import { fmtDate, fmtInt, fmtPct } from '@/shared/lib/format'
import { blocName, blocShort, personName } from '@/shared/lib/names'
import { useIdParam } from '@/shared/lib/params'
import {
  Badge,
  Card,
  DataTable,
  ErrorState,
  MetricInfo,
  MetricLabel,
  NotFoundState,
  PageHeader,
  Pagination,
  PersonaCell,
  PrefetchLink,
  ResultadoBadge,
  Select,
  Skeleton,
  Stat,
  type Column,
  type SortState,
  Titulo,
} from '@/shared/ui'
import { useBloque, useBloqueCohesion, useSimilitudBloques } from '../api/queries'

const POSICION: Record<string, string> = { AFIRMATIVO: 'A favor', NEGATIVO: 'En contra', ABSTENCION: 'Abstención', EMPATE: 'Dividido' }
const ORDEN_COHESION: SortState = { id: 'rice', dir: 'asc' }

function Miembros({ bloque, anio }: { bloque: BloqueDetalle; anio: number | undefined }) {
  const rows = useMemo(() => {
    const lista = anio === undefined ? bloque.miembros : bloque.miembros.filter((m) => m.inicio.slice(0, 4) <= String(anio) && m.fin.slice(0, 4) >= String(anio))
    return [...lista].sort((a, b) => a.persona.nombreCompleto.localeCompare(b.persona.nombreCompleto, 'es'))
  }, [bloque, anio])
  const columns = useMemo<Column<BloqueMiembro>[]>(
    () => [
      { id: 'persona', header: 'Diputado/a', cell: (m) => <PersonaCell persona={m.persona} /> },
      { id: 'inicio', header: 'Desde', numeric: true, cell: (m) => fmtDate(m.inicio) },
      { id: 'fin', header: 'Hasta', numeric: true, cell: (m) => fmtDate(m.fin) },
    ],
    [],
  )
  return (
    <Card as="section" padding="flush" title={`Integrantes${anio ? ` en ${anio}` : ''}`} description={`${fmtInt(rows.length)} personas con membresía en ese año. Las fechas son la primera y última votación en el bloque.`}>
      <DataTable caption="Integrantes del bloque" columns={columns} rows={rows} rowKey={(m) => `${m.persona.id}-${m.inicio}`} dense maxHeight="26rem" empty="Sin integrantes registrados ese año." />
    </Card>
  )
}

export function BloqueDetailPage() {
  const id = useIdParam()
  const colorOf = useBlocColor()
  const { data: bloque, isPending, error, refetch } = useBloque(id)
  const { anioDefault } = useAnios()
  const anios = useMemo(() => [...(bloque?.stats ?? [])].map((s) => s.anio).sort((a, b) => b - a), [bloque])
  const [anioParam, setAnio] = useUrlParam('anio', codecs.int(1983, 2100), 0)
  const anio = anios.includes(anioParam) ? anioParam : anioDefault !== undefined && anios.includes(anioDefault) ? anioDefault : anios[0]
  const fila = bloque?.stats.find((s) => s.anio === anio)

  const [page, setPage] = usePageParam()
  const [sort, setSort] = useUrlParam<SortState>('orden', codecs.sort, ORDEN_COHESION)
  const cohesion = useBloqueCohesion(id, { anio, sort: sort.id, order: sort.dir, page, limit: 10 }, anio !== undefined)
  // Con un solo `bloqueId` el endpoint devuelve todos los pares en los que participa ese bloque.
  const similitud = useSimilitudBloques({ anio, bloqueId: id ?? undefined, minMiembros: 1, minComparables: 20 }, anio !== undefined && id !== null)
  const disidentes = useApiPage<RankingFila>('/analitica/rankings', { anio, bloqueId: id ?? undefined, metrica: 'rebeldias', order: 'desc', minVotaciones: 10, limit: 10 }, { enabled: anio !== undefined && id !== null })

  const serie = useMemo(() => {
    const sorted = [...(bloque?.stats ?? [])].sort((a, b) => a.anio - b.anio)
    const at = (a: number) => new Date(Date.UTC(a, 6, 1))
    return [
      { id: 'rice', label: 'Cohesión (Rice)', color: 'var(--accent)', points: sorted.map((s) => ({ x: at(s.anio), y: s.cohesionRiceMedia })) },
      { id: 'presentismo', label: 'Presentismo', color: 'var(--vote-abstencion)', points: sorted.map((s) => ({ x: at(s.anio), y: s.presentismo })) },
      { id: 'exito', label: 'Tasa de éxito', color: 'var(--vote-afirmativo)', dashed: true, points: sorted.map((s) => ({ x: at(s.anio), y: s.tasaExito })) },
    ]
  }, [bloque])
  const serieMiembros = useMemo(() => {
    const sorted = [...(bloque?.stats ?? [])].sort((a, b) => a.anio - b.anio)
    const at = (a: number) => new Date(Date.UTC(a, 6, 1))
    return [
      { id: 'miembros', label: 'Personas distintas en el año', color: 'var(--ink-subtle)', dashed: true, points: sorted.map((s) => ({ x: at(s.anio), y: s.miembros })) },
      { id: 'max', label: 'Máximo simultáneo', color: bloque ? colorOf(bloque) : 'var(--accent)', points: sorted.map((s) => ({ x: at(s.anio), y: s.miembrosMaxSimultaneos })) },
    ]
  }, [bloque, colorOf])

  const similares = useMemo(() => {
    if (!similitud.data || !id) return []
    const refs = new Map(similitud.data.bloques.map((b) => [b.id, b]))
    return similitud.data.pares
      .filter((p) => p.a === id || p.b === id)
      .map((p) => ({ par: p, otro: refs.get(p.a === id ? p.b : p.a) }))
      .filter((x) => x.otro !== undefined)
      .sort((x, y) => y.par.indice - x.par.indice)
      .map(({ par, otro }) => ({
        id: otro!.id,
        label: blocName(otro!.nombre),
        sublabel: `${fmtInt(otro!.miembros)} miembros · ${fmtInt(par.comparables)} votaciones comparables`,
        value: par.indice,
        color: colorOf(otro),
        to: `/bloques/${otro!.id}`,
      }))
  }, [similitud.data, id, colorOf])

  const columns = useMemo<Column<CohesionPunto>[]>(
    () => [
      { id: 'fecha', header: 'Fecha', numeric: true, sortable: true, sortFirst: 'desc', width: '7rem', cell: (c) => <span className="whitespace-nowrap">{fmtDate(c.fecha)}</span> },
      {
        id: 'titulo',
        header: 'Votación',
        cell: (c) => (
          <span className="flex flex-col gap-1.5">
            <PrefetchLink to={`/votaciones/${c.votacionId}`} className="line-clamp-2 rounded-sm font-medium text-ink hover:underline">
              <Titulo texto={c.titulo} />
            </PrefetchLink>
            <StackedShareBar size="sm" showLegend={false} ariaLabel="Cómo votó el bloque" segments={conteoSegments(c)} />
            <span className="num text-xs text-ink-muted">
              {fmtInt(c.afirmativos)} a favor · {fmtInt(c.negativos)} en contra · {fmtInt(c.abstenciones)} abst. · {fmtInt(c.ausentes)} ausentes
            </span>
          </span>
        ),
      },
      { id: 'posicion', header: 'Posición del bloque', cell: (c) => (c.posicionMayoritaria ? POSICION[c.posicionMayoritaria] : '—'), responsive: 'hidden md:table-cell' },
      { id: 'resultado', header: 'Resultado', cell: (c) => <ResultadoBadge resultado={c.resultado} />, responsive: 'hidden sm:table-cell' },
      { id: 'rice', header: METRICAS.rice.short, info: <MetricInfo metrica="rice" />, numeric: true, sortable: true, sortFirst: 'asc', cell: (c) => fmtPct(c.rice, 1) },
    ],
    [],
  )

  if (id === null || (isApiError(error) && error.isNotFound)) return <NotFoundState title="No encontramos ese bloque" description="Puede que el enlace esté incompleto." />
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />

  const nombre = bloque ? blocName(bloque.nombre) : ''
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[{ label: 'Bloques', to: '/bloques' }, { label: nombre || '…' }]}
        title={isPending ? <Skeleton className="h-10 w-80 max-w-full" /> : nombre}
        media={<span aria-hidden className="block size-14 rounded-lg" style={{ backgroundColor: bloque ? colorOf(bloque) : 'var(--surface-3)' }} />}
        lede={
          bloque ? (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base">
              {bloque.activo ? <Badge tone="ok">Vigente</Badge> : <Badge>Histórico</Badge>}
              <span className="num">
                {fmtDate(bloque.desde)} – {bloque.activo ? 'hoy' : fmtDate(bloque.hasta)}
              </span>
              <span className="num">{fmtInt(bloque.personas)} diputados en total</span>
              {bloque.familia ? <span>Familia: {bloque.familia}</span> : null}
            </span>
          ) : undefined
        }
        actions={<Select label="Año" className="w-28" value={anio ?? null} onChange={(value) => setAnio(value ?? 0)} options={anios.map((a) => ({ value: a, label: String(a) }))} />}
      >
        {bloque && bloque.alias.length > 0 ? <p className="text-sm text-ink-muted">También figura en las actas como: {bloque.alias.slice(0, 6).join(' · ')}{bloque.alias.length > 6 ? ` y ${bloque.alias.length - 6} más` : ''}</p> : null}
      </PageHeader>

      <Card as="section" title={`Indicadores de ${anio ?? '…'}`}>
        {isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : fila ? (
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Miembros en el año" value={fmtInt(fila.miembros)} hint={fila.miembrosMaxSimultaneos != null ? `máximo simultáneo: ${fmtInt(fila.miembrosMaxSimultaneos)}` : 'personas distintas'} />
            <Stat label={<MetricLabel metrica="rice" />} value={fmtPct(fila.cohesionRiceMedia, 1)} hint="promedio del año" />
            <Stat label="Votaciones divididas" value={fmtInt(fila.votacionesDivididas)} hint={`de ${fmtInt(fila.votaciones)} votaciones`} />
            <Stat label={<MetricLabel metrica="presentismo" />} value={fmtPct(fila.presentismo, 1)} />
            <Stat label={<MetricLabel metrica="exito" />} value={fmtPct(fila.tasaExito, 1)} hint="votó con el resultado" />
            <Stat label="Votaciones" value={fmtInt(fila.votaciones)} hint="con participación del bloque" />
          </div>
        ) : (
          <p className="text-sm text-ink-muted">El bloque no tiene votaciones registradas ese año.</p>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card as="section" title="Cohesión, presentismo y éxito por año">
          <TimeSeries series={serie} loading={isPending} yDomain={[0, 1]} yFormat={(v) => fmtPct(v)} xFormat={(x) => String(new Date(x).getUTCFullYear())} ariaLabel="Cohesión, presentismo y tasa de éxito por año" />
        </Card>
        <Card as="section" title="Tamaño del bloque" description="Personas distintas que votaron por el bloque cada año y el máximo que lo integró a la vez (un bloque con recambios suma más personas que bancas).">
          <TimeSeries series={serieMiembros} loading={isPending} yFormat={(v) => fmtInt(v)} xFormat={(x) => String(new Date(x).getUTCFullYear())} ariaLabel="Miembros del bloque por año" />
        </Card>
      </div>

      <Card
        as="section"
        padding="flush"
        title={`Votaciones de ${anio ?? '…'}, de la más dividida a la más unida`}
        description={
          cohesion.data ? `Cohesión media del año: ${fmtPct(cohesion.data.meta.resumen.riceMedia, 1)} · mínima: ${fmtPct(cohesion.data.meta.resumen.riceMin, 1)} · ${fmtInt(cohesion.data.meta.resumen.votacionesConRice)} votaciones con índice.` : undefined
        }
        footer={cohesion.data ? <Pagination page={cohesion.data.meta.page} pageSize={cohesion.data.meta.limit} total={cohesion.data.meta.total} onPageChange={setPage} itemsLabel="votaciones" /> : undefined}
      >
        <DataTable
          caption="Cohesión del bloque por votación"
          columns={columns}
          rows={cohesion.data?.data}
          rowKey={(c) => c.votacionId}
          sort={sort}
          onSortChange={setSort}
          loading={cohesion.isPending}
          fetching={cohesion.isFetching}
          error={cohesion.error}
          onRetry={() => void cohesion.refetch()}
          skeletonRows={6}
          empty="Sin votaciones ese año."
        />
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card as="section" title={`Bloques con voto más parecido en ${anio ?? '…'}`} description={<MetricLabel metrica="similitud">Coincidencia entre las posiciones mayoritarias de cada bloque</MetricLabel>}>
          <RankedBars
            data={similares.slice(0, 12)}
            loading={similitud.isPending}
            error={similitud.error}
            onRetry={() => void similitud.refetch()}
            max={1}
            valueFormat={(v) => fmtPct(v, 1)}
            ariaLabel="Similitud con otros bloques"
            emptyDescription="No hay otros bloques con suficientes votaciones comparables ese año."
          />
        </Card>
        <Card as="section" title={`Quiénes más votaron distinto al bloque en ${anio ?? '…'}`} description={<MetricLabel metrica="rebeldias">Ranking interno de rebeldías</MetricLabel>}>
          <RankedBars
            data={(disidentes.data?.data ?? []).filter((r) => (r.rebeldias ?? 0) > 0).map((r) => ({
              id: r.persona.id,
              label: personName(r.persona.nombreCompleto),
              sublabel: `lealtad ${fmtPct(r.lealtadBloque, 1)} · ${blocShort(r.bloque?.nombre)}`,
              value: r.rebeldias ?? 0,
              color: colorOf(r.bloque),
              to: `/diputados/${r.persona.id}`,
            }))}
            loading={disidentes.isPending}
            error={disidentes.error}
            onRetry={() => void disidentes.refetch()}
            valueFormat={(v) => fmtInt(v)}
            ariaLabel="Diputados con más votos disidentes"
            emptyTitle="Sin disidencias"
            emptyDescription="Nadie votó contra la mayoría del bloque ese año (o es un monobloque)."
          />
        </Card>
      </div>

      {bloque ? <Miembros bloque={bloque} anio={anio} /> : null}
    </div>
  )
}
