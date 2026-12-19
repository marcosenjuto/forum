import { useMemo } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { IntervencionItem } from '@/features/intervenciones/components/IntervencionItem'
import { estadoLabelSingular } from '@/features/sesiones/estados'
import { useAnios, useBlocColor, useCatalogos } from '@/shared/api/catalog'
import { useFotoUrl } from '@/shared/api/fotos'
import type { AsistenciaDePersona, PersonaDetalle, PersonaSimilar, PersonaStatsAnual, ValorVoto, VotoDePersona } from '@/shared/api/contracts'
import { RankedBars, StackedShareBar, TimelineStrip, TimeSeries, type TimelineRow } from '@/shared/charts'
import { METRICAS } from '@/shared/domain/metricas'
import { conteoSegments, isValorVoto, VALORES_VOTO, VOTO_META } from '@/shared/domain/votes'
import { codecs, usePageParam, useUrlParam } from '@/shared/filters'
import { fmtDate, fmtDateTime, fmtInt, fmtPct } from '@/shared/lib/format'
import { blocName, blocShort, personName } from '@/shared/lib/names'
import { useIdParam } from '@/shared/lib/params'
import {
  Avatar,
  Badge,
  BlocChip,
  BloqueFuenteMark,
  Card,
  DataTable,
  DateRange,
  EmptyState,
  ErrorState,
  MetricInfo,
  MetricLabel,
  NotFoundState,
  PageHeader,
  Pagination,
  PrefetchLink,
  ResultadoBadge,
  SearchInput,
  Segmented,
  Select,
  Skeleton,
  Stat,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  VoteBadge,
  type Column,
  Titulo,
} from '@/shared/ui'
import { isApiError } from '@/shared/lib/api'
import { useDiputado, useDiputadoAsistencia, useDiputadoIntervenciones, useDiputadoSimilares, useDiputadoStats, useDiputadoStatsPeriodo, useDiputadoVotos } from '../api/queries'
import { OrigenFlags } from '../components/OrigenFlags'

const VISTAS = ['resumen', 'votos', 'intervenciones', 'asistencia'] as const
const vistaCodec = codecs.enumOf(VISTAS)
const POSICION_LABEL: Record<string, string> = { AFIRMATIVO: 'A favor', NEGATIVO: 'En contra', ABSTENCION: 'Abstención', EMPATE: 'Dividido' }

/** Una fila de indicadores, de un año o de un período legislativo. */
type FilaStats = Omit<PersonaStatsAnual, 'anio'> & { clave: number }
const porCodec = codecs.enumOf(['anio', 'periodo'] as const)

function Resumen({ persona, stats, statsPending }: { persona: PersonaDetalle; stats: PersonaStatsAnual[] | undefined; statsPending: boolean }) {
  const colorOf = useBlocColor()
  const [por, setPor] = useUrlParam('por', porCodec, 'anio')
  const porPeriodo = por === 'periodo'
  const statsPeriodo = useDiputadoStatsPeriodo(persona.id, porPeriodo)
  const filas = useMemo<FilaStats[]>(
    () =>
      porPeriodo
        ? (statsPeriodo.data ?? []).map(({ periodo, ...resto }) => ({ ...resto, clave: periodo }))
        : (stats ?? []).map(({ anio: clave, ...resto }) => ({ ...resto, clave })),
    [porPeriodo, statsPeriodo.data, stats],
  )
  const filasPending = porPeriodo ? statsPeriodo.isPending : statsPending
  const claves = useMemo(() => filas.map((f) => f.clave).sort((a, b) => b - a), [filas])
  const [anioParam, setAnio] = useUrlParam('anio', codecs.int(1983, 2100), 0)
  const [periodoParam, setPeriodo] = useUrlParam('periodo', codecs.int(1, 999), 0)
  const elegida = porPeriodo ? periodoParam : anioParam
  const clave = claves.includes(elegida) ? elegida : claves[0]
  const fila = filas.find((f) => f.clave === clave)
  // Similitud solo existe por año calendario: por período se usa el último año con datos de la persona.
  const anio = porPeriodo ? undefined : clave
  const recorte = clave === undefined ? '…' : porPeriodo ? `el período ${clave}` : String(clave)
  const [minComparables, setMinComparables] = useUrlParam('minComparables', codecs.int(1, 500), 30)
  const similares = useDiputadoSimilares(persona.id, { anio, limit: 8, minComparables }, porPeriodo || anio !== undefined)

  const timeline = useMemo<TimelineRow[]>(() => {
    const rows: TimelineRow[] = []
    if (persona.listaMandatos.length > 0) {
      rows.push({
        id: 'mandatos',
        label: 'Mandato oficial',
        spans: persona.listaMandatos.map((m) => ({ id: m.id, start: m.desde, end: m.hasta, label: m.distrito.nombre, sublabel: `Mandato ${m.inicio.slice(0, 4)}–${m.fin.slice(0, 4)}`, color: 'var(--ink-subtle)' })),
      })
    }
    if (persona.mandatosDerivados.length > 0) {
      rows.push({
        id: 'derivados',
        label: 'Actividad en actas',
        spans: persona.mandatosDerivados.map((m, i) => ({
          id: i,
          start: m.primeraVotacion,
          end: m.ultimaVotacion,
          label: m.distrito?.nombre ?? 'Sin distrito',
          sublabel: `${fmtInt(m.votaciones)} votaciones registradas (sin mandato oficial)`,
          color: 'var(--line-strong)',
        })),
      })
    }
    if (persona.bloques.length > 0) {
      rows.push({
        id: 'bloques',
        label: 'Bloque',
        spans: persona.bloques.map((b, i) => ({ id: i, start: b.inicio, end: b.fin, label: blocShort(b.bloque.nombre), sublabel: blocName(b.bloque.nombre), color: colorOf(b.bloque) })),
      })
    }
    return rows
  }, [persona, colorOf])

  const serie = useMemo(() => {
    const sorted = [...(stats ?? [])].sort((a, b) => a.anio - b.anio)
    const at = (s: PersonaStatsAnual) => new Date(Date.UTC(s.anio, 6, 1))
    return [
      { id: 'presentismo', label: 'Presentismo en votaciones', color: 'var(--accent)', points: sorted.map((s) => ({ x: at(s), y: s.presentismo })) },
      { id: 'asistencia', label: 'Asistencia a sesiones (oficial)', color: 'var(--vote-abstencion)', points: sorted.map((s) => ({ x: at(s), y: s.asistenciaSesiones })) },
      { id: 'lealtad', label: 'Lealtad al bloque', color: 'var(--vote-negativo)', dashed: true, points: sorted.map((s) => ({ x: at(s), y: s.lealtadBloque })) },
    ]
  }, [stats])

  const similarBars = (lista: PersonaSimilar[] | undefined) =>
    (lista ?? []).map((s) => ({
      id: s.persona.id,
      label: personName(s.persona.nombreCompleto),
      sublabel: `${blocShort(s.bloque?.nombre)} · ${fmtInt(s.coincidencias)} de ${fmtInt(s.comparables)} comparables`,
      value: s.indice,
      color: colorOf(s.bloque),
      to: `/diputados/${s.persona.id}`,
    }))

  return (
    <div className="flex flex-col gap-6">
      <Card
        as="section"
        title={porPeriodo ? 'Indicadores por período legislativo' : 'Indicadores por año'}
        description={fila?.bloque ? `En ${recorte}: ${blocName(fila.bloque.nombre)}${fila.distrito ? ` · ${fila.distrito.nombre}` : ''}` : undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Segmented label="Agrupar por" value={por} onChange={(value) => setPor(value)} options={[{ value: 'anio', label: 'Año' }, { value: 'periodo', label: 'Período' }]} />
            <Select
              label={porPeriodo ? 'Período' : 'Año'}
              hideLabel
              className="w-28"
              value={clave ?? null}
              onChange={(value) => (porPeriodo ? setPeriodo(value ?? 0) : setAnio(value ?? 0))}
              options={claves.map((c) => ({ value: c, label: String(c) }))}
            />
          </div>
        }
      >
        {filasPending ? (
          <Skeleton className="h-28 w-full" />
        ) : !fila ? (
          <EmptyState compact title="Sin votaciones registradas" description="Esta persona no tiene votaciones nominales en los datos." />
        ) : (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-3 xl:grid-cols-6">
              <Stat
                label={<MetricLabel metrica="asistencia" />}
                value={fmtPct(fila.asistenciaSesiones, 1)}
                hint={fila.sesionesPosibles != null ? `${fmtInt(fila.sesionesPresente)} de ${fmtInt(fila.sesionesPosibles)} sesiones` : porPeriodo ? 'Solo se calcula por año' : 'Sin diarios procesados ese año'}
              />
              <Stat
                label={<MetricLabel metrica="presentismo" />}
                value={fmtPct(fila.presentismo, 1)}
                hint={`${fmtInt(fila.votacionesPosibles - fila.ausentes)} de ${fmtInt(fila.votacionesPosibles)} votaciones`}
              />
              <Stat label={<MetricLabel metrica="lealtad" />} value={fmtPct(fila.lealtadBloque, 1)} hint="coincidió con su bloque" />
              <Stat label={<MetricLabel metrica="rebeldias" />} value={fmtInt(fila.rebeldias)} hint="votos contra su bloque" />
              <Stat label={<MetricLabel metrica="intervenciones" />} value={fmtInt(fila.intervenciones)} hint="turnos en el recinto" />
              <Stat label={<MetricLabel metrica="palabras" />} value={fmtInt(fila.palabras)} hint="en el Diario de Sesiones" />
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-ink">Cómo votó en {recorte}</p>
              <StackedShareBar size="lg" showValues ariaLabel={`Distribución de sus votos en ${recorte}`} segments={conteoSegments(fila)} />
              {fila.sinVotar > 0 ? <p className="mt-2 text-xs text-ink-muted">Además, {fmtInt(fila.sinVotar)} votaciones en las que figura sin votar (por ejemplo, por presidir).</p> : null}
            </div>
          </div>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card as="section" title="Evolución" description="Un punto por año. La asistencia oficial solo existe donde hay diarios procesados.">
          <TimeSeries series={serie} loading={statsPending} yDomain={[0, 1]} yFormat={(v) => fmtPct(v)} xFormat={(x) => String(new Date(x).getUTCFullYear())} ariaLabel="Presentismo, asistencia y lealtad por año" />
        </Card>
        <Card as="section" title="Trayectoria" description="Mandatos y bloques que integró. Los tramos sin mandato oficial salen de las actas de votación.">
          <TimelineStrip rows={timeline} ariaLabel="Mandatos y bloques a lo largo del tiempo" emptyDescription="No hay mandatos ni membresías registradas." />
        </Card>
      </div>

      <Card
        as="section"
        title={`Con quiénes votó más y menos parecido${similares.data?.anio ? ` en ${similares.data.anio}` : ''}`}
        description={<MetricLabel metrica="similitud">Coincidencia sobre votaciones comparables</MetricLabel>}
        actions={
          <Select
            label="Mínimo de votaciones comparables"
            className="w-56"
            value={minComparables}
            onChange={(value) => setMinComparables(value ?? 30)}
            options={[10, 30, 50, 100].map((n) => ({ value: n, label: `${n} comparables o más` }))}
          />
        }
      >
        <div className="grid gap-8 md:grid-cols-2">
          <div>
            <p className="mb-3 text-sm font-medium text-ink">Más parecidos</p>
            <RankedBars
              data={similarBars(similares.data?.masSimilares)}
              loading={similares.isPending}
              error={similares.error}
              onRetry={() => void similares.refetch()}
              max={1}
              valueFormat={(v) => fmtPct(v, 1)}
              ariaLabel="Diputados con voto más parecido"
              emptyDescription="Nadie alcanza el mínimo de votaciones comparables. Probá bajarlo."
            />
          </div>
          <div>
            <p className="mb-3 text-sm font-medium text-ink">Menos parecidos</p>
            <RankedBars
              data={similarBars(similares.data?.menosSimilares)}
              loading={similares.isPending}
              error={similares.error}
              onRetry={() => void similares.refetch()}
              max={1}
              valueFormat={(v) => fmtPct(v, 1)}
              ariaLabel="Diputados con voto menos parecido"
              emptyDescription="Nadie alcanza el mínimo de votaciones comparables. Probá bajarlo."
            />
          </div>
        </div>
      </Card>
    </div>
  )
}

function Votos({ id }: { id: string }) {
  const [page, setPage] = usePageParam()
  const [q, setQ] = useUrlParam('q', codecs.string, '')
  const [valorRaw, setValor] = useUrlParam('valor', codecs.string, '')
  const valor = isValorVoto(valorRaw) ? valorRaw : undefined
  const [disidente, setDisidente] = useUrlParam('disidente', codecs.bool, false)
  const [desde, setDesde] = useUrlParam('desde', codecs.string, '')
  const [hasta, setHasta] = useUrlParam('hasta', codecs.string, '')
  const { data, isPending, isFetching, error, refetch } = useDiputadoVotos(id, {
    q: q.length >= 2 ? q : undefined,
    valor,
    disidente: disidente ? true : undefined,
    desde: desde || undefined,
    hasta: hasta || undefined,
    page,
    limit: 25,
  })

  const columns = useMemo<Column<VotoDePersona>[]>(
    () => [
      { id: 'fecha', header: 'Fecha', numeric: true, width: '9rem', cell: (v) => <span className="whitespace-nowrap">{fmtDateTime(v.votacion.fechaHora)}</span> },
      {
        id: 'titulo',
        header: 'Votación',
        cell: (v) => (
          <span className="flex min-w-0 flex-col gap-1">
            <PrefetchLink to={`/votaciones/${v.votacion.id}`} className="line-clamp-2 rounded-sm font-medium text-ink hover:underline">
              <Titulo texto={v.votacion.titulo} />
            </PrefetchLink>
            <span className="flex flex-wrap items-center gap-2">
              <ResultadoBadge resultado={v.votacion.resultado} />
              {v.disidente ? <Badge tone="warn">Votó distinto a su bloque</Badge> : null}
            </span>
          </span>
        ),
      },
      { id: 'valor', header: 'Su voto', cell: (v) => <VoteBadge voto={v.valor} /> },
      {
        id: 'bloque',
        header: 'Bloque en ese momento',
        responsive: 'hidden md:table-cell',
        cell: (v) => (
          <span className="flex flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-1.5">
              <BlocChip bloque={v.bloque} size="sm" />
              <BloqueFuenteMark fuente={v.bloqueFuente} impreso={v.bloqueImpresoRef} padron={v.bloquePadronRef} />
            </span>
            {v.posicionBloque ? <span className="text-xs text-ink-muted">El bloque: {POSICION_LABEL[v.posicionBloque] ?? v.posicionBloque}</span> : null}
          </span>
        ),
      },
    ],
    [],
  )

  return (
    <Card
      as="section"
      padding="flush"
      title="Sus votos"
      description="Todas las votaciones nominales en las que figura, con el bloque que integraba en ese momento. Cuando ese bloque no sale del padrón oficial, una marca explica de dónde sale."
      footer={data ? <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} onPageChange={setPage} itemsLabel="votos" /> : undefined}
    >
      <div className="flex flex-wrap items-end gap-3 border-b border-line px-4 py-3 sm:px-5">
        <SearchInput label="Buscar en el título" value={q} onChange={(value) => setQ(value, { replace: true })} placeholder="presupuesto, jubilaciones…" className="w-full sm:w-64" />
        <Select<ValorVoto>
          label="Su voto"
          placeholder="Todos"
          className="w-40"
          value={valor ?? null}
          onChange={(value) => setValor(value ?? '')}
          options={VALORES_VOTO.map((v) => ({ value: v, label: VOTO_META[v].label }))}
        />
        <Select
          label="Respecto de su bloque"
          className="w-52"
          value={disidente ? 'si' : 'todos'}
          onChange={(value) => setDisidente(value === 'si')}
          options={[{ value: 'todos', label: 'Todos los votos' }, { value: 'si', label: 'Solo votos disidentes' }]}
        />
        <DateRange
          value={{ desde: desde || undefined, hasta: hasta || undefined }}
          onChange={(range) => {
            if ((range.desde ?? '') !== desde) setDesde(range.desde ?? '')
            if ((range.hasta ?? '') !== hasta) setHasta(range.hasta ?? '')
          }}
        />
      </div>
      <DataTable
        caption="Votos del diputado"
        columns={columns}
        rows={data?.data}
        rowKey={(v) => v.votacion.id}
        loading={isPending}
        fetching={isFetching}
        error={error}
        onRetry={() => void refetch()}
        empty="Ningún voto coincide con estos filtros."
      />
    </Card>
  )
}

function Intervenciones({ id }: { id: string }) {
  const [page, setPage] = usePageParam()
  const [q, setQ] = useUrlParam('q', codecs.string, '')
  const { data, isPending, isFetching, error, refetch } = useDiputadoIntervenciones(id, { q: q.length >= 2 ? q : undefined, page, limit: 15 })
  return (
    <Card
      as="section"
      padding="flush"
      title="Sus intervenciones"
      description="Lo que dijo en el recinto según el Diario de Sesiones. Buscá palabras, una &quot;frase exacta&quot; o excluí con -palabra."
      footer={data ? <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} onPageChange={setPage} itemsLabel="intervenciones" /> : undefined}
    >
      <div className="border-b border-line px-4 py-3 sm:px-5">
        <SearchInput label="Buscar en sus discursos" value={q} onChange={(value) => setQ(value, { replace: true })} placeholder="educación, &quot;deuda externa&quot;…" className="w-full sm:w-96" />
      </div>
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isPending ? (
        <div className="flex flex-col gap-4 p-5">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : data.data.length === 0 ? (
        <EmptyState title="Sin intervenciones" description={q ? 'Ninguna intervención coincide con la búsqueda.' : 'No hay intervenciones registradas (los diarios procesados empiezan en 2010).'} />
      ) : (
        <ul className={isFetching ? 'divide-y divide-line opacity-60 transition-opacity' : 'divide-y divide-line transition-opacity'}>
          {data.data.map((item) => (
            <li key={item.id}>
              <IntervencionItem item={item} hideSpeaker />
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function Asistencia({ stats, pending }: { stats: PersonaStatsAnual[] | undefined; pending: boolean }) {
  const rows = useMemo(() => [...(stats ?? [])].sort((a, b) => b.anio - a.anio), [stats])
  const columns = useMemo<Column<PersonaStatsAnual>[]>(
    () => [
      { id: 'anio', header: 'Año', numeric: true, cell: (s) => <span className="font-medium">{s.anio}</span> },
      { id: 'bloque', header: 'Bloque', cell: (s) => <BlocChip bloque={s.bloque} size="sm" />, responsive: 'hidden sm:table-cell' },
      { id: 'sesiones', header: 'Sesiones presentes', numeric: true, cell: (s) => (s.sesionesPosibles != null ? `${fmtInt(s.sesionesPresente)} / ${fmtInt(s.sesionesPosibles)}` : '—') },
      { id: 'asistencia', header: METRICAS.asistencia.short, info: <MetricInfo metrica="asistencia" />, numeric: true, cell: (s) => fmtPct(s.asistenciaSesiones, 1) },
      { id: 'votaciones', header: 'Votaciones presentes', numeric: true, cell: (s) => `${fmtInt(s.votacionesPosibles - s.ausentes)} / ${fmtInt(s.votacionesPosibles)}` },
      { id: 'presentismo', header: METRICAS.presentismo.short, info: <MetricInfo metrica="presentismo" />, numeric: true, cell: (s) => fmtPct(s.presentismo, 1) },
    ],
    [],
  )
  return (
    <Card
      as="section"
      padding="flush"
      title="Asistencia y presentismo, año por año"
      description="Dos medidas distintas: la asistencia oficial cuenta sesiones (según la nómina del Diario); el presentismo cuenta votaciones nominales."
    >
      <DataTable caption="Asistencia por año" columns={columns} rows={rows} rowKey={(s) => s.anio} loading={pending} dense empty="Sin datos de asistencia." />
    </Card>
  )
}

function AsistenciaSesiones({ id }: { id: string }) {
  const [page, setPage] = usePageParam()
  const [anio, setAnio] = useUrlParam('anioAsistencia', codecs.int(1983, 2100), 0)
  const [estado, setEstado] = useUrlParam('estado', codecs.string, '')
  const { aniosConDiarios } = useAnios()
  const catalogos = useCatalogos()
  const { data, isPending, isFetching, error, refetch } = useDiputadoAsistencia(id, { anio: anio || undefined, estado: estado || undefined, page, limit: 25 })

  const columns = useMemo<Column<AsistenciaDePersona>[]>(
    () => [
      { id: 'fecha', header: 'Fecha', numeric: true, cell: (a) => <span className="whitespace-nowrap">{fmtDate(a.fecha)}</span> },
      {
        id: 'sesion',
        header: 'Sesión',
        // En el celular la situación va dentro de esta celda (la columna propia se oculta) para que la fila entre sin desplazamiento.
        cell: (a) => (
          <span className="flex flex-col items-start gap-1">
          <PrefetchLink to={`/sesiones/${a.reunionId}?vista=asistencia`} prefetchPath={`/reuniones/${a.reunionId}`} className="flex min-w-32 flex-col rounded-sm font-medium text-ink hover:underline sm:block">
            <span className="whitespace-nowrap">{a.periodo != null && a.reunionNo != null ? `Período ${a.periodo}, reunión ${a.reunionNo}` : a.reunionId}</span>
            {a.tipo ? (
              <span className="font-normal text-ink-muted">
                <span className="hidden sm:inline"> · </span>
                {a.tipo}
              </span>
            ) : null}
          </PrefetchLink>
          <span className="sm:hidden"><Badge tone={a.estado === 'PRESENTE' ? 'ok' : a.estado === 'AUSENTE_CON_AVISO' ? 'warn' : 'neutral'}>{estadoLabelSingular(a.estado)}</Badge></span>
          </span>
        ),
      },
      {
        id: 'estado',
        header: 'Situación',
        cell: (a) => <Badge tone={a.estado === 'PRESENTE' ? 'ok' : a.estado === 'AUSENTE_CON_AVISO' ? 'warn' : 'neutral'}>{estadoLabelSingular(a.estado)}</Badge>,
        responsive: 'hidden sm:table-cell',
      },
      { id: 'impresa', header: 'Como figura en el diario', cell: (a) => <span className="text-xs text-ink-muted">{a.categoriaImpresa ?? '—'}</span>, responsive: 'hidden md:table-cell' },
    ],
    [],
  )

  return (
    <Card
      as="section"
      padding="flush"
      title="Asistencia oficial, sesión por sesión"
      description="Una fila por cada sesión en cuya nómina impresa (Diario de Sesiones) figura. Solo existe para las sesiones con diario procesado."
      footer={data ? <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} onPageChange={setPage} itemsLabel="sesiones" /> : undefined}
    >
      <div className="flex flex-wrap items-end gap-3 border-b border-line px-4 py-3 sm:px-5">
        <Select label="Año" placeholder="Todos" className="w-28" value={anio || null} onChange={(value) => setAnio(value ?? 0)} options={aniosConDiarios.map((a) => ({ value: a, label: String(a) }))} />
        <Select
          label="Situación"
          placeholder="Todas"
          className="w-64"
          value={estado || null}
          onChange={(value) => setEstado(value ?? '')}
          options={(catalogos.data?.estadosAsistencia ?? []).map((c) => ({ value: c.valor, label: estadoLabelSingular(c.valor) }))}
        />
      </div>
      <DataTable
        caption="Asistencia oficial por sesión"
        columns={columns}
        rows={data?.data}
        rowKey={(a) => a.reunionId}
        loading={isPending}
        fetching={isFetching}
        error={error}
        onRetry={() => void refetch()}
        dense
        empty="No figura en la nómina de ningún diario con estos filtros."
      />
    </Card>
  )
}

export function DiputadoDetailPage() {
  const id = useIdParam()
  const { data: persona, isPending, error, refetch } = useDiputado(id)
  const stats = useDiputadoStats(id)
  const fotoUrl = useFotoUrl()
  const [vista, setVista] = useUrlParam('vista', vistaCodec, 'resumen')

  if (id === null || (isApiError(error) && error.isNotFound)) {
    return <NotFoundState title="No encontramos a esa persona" description="Puede que el enlace esté incompleto o que el identificador ya no exista." />
  }
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />
  // La API resuelve ids viejos (personas fusionadas): se corrige la URL para que el enlace compartido sea el canónico.
  if (persona && persona.canonicalId !== id) return <Navigate to={`/diputados/${persona.canonicalId}`} replace />

  const nombre = persona ? personName(persona.nombreCompleto) : ''
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[{ label: 'Diputados', to: '/diputados' }, { label: nombre || '…' }]}
        title={isPending ? <Skeleton className="h-10 w-72 max-w-full" /> : nombre}
        media={<Avatar name={nombre || '?'} src={fotoUrl(persona?.id, 'large')} size="xl" />}
        lede={
          persona ? (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-base">
              <BlocChip bloque={persona.bloque} />
              {persona.distrito ? <span>{persona.distrito.nombre}</span> : null}
              <span className="num text-ink-muted">
                {fmtDate(persona.desde)} – {fmtDate(persona.hasta)}
              </span>
            </span>
          ) : undefined
        }
      >
        {persona ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-muted">
            <OrigenFlags origen={persona.origen} revisionPendiente={persona.revisionPendiente} />
            <span className="num">{fmtInt(persona.mandatos)} {persona.mandatos === 1 ? 'mandato oficial' : 'mandatos oficiales'}</span>
            <span className="num">{fmtInt(persona.votos)} votos registrados</span>
            <span className="num">{fmtInt(persona.intervenciones)} intervenciones</span>
            {persona.interbloqueActual ? <span title={`Foto al ${fmtDate(persona.interbloqueActual.fechaSnapshot)}`}>Interbloque: {blocName(persona.interbloqueActual.nombre)}</span> : null}
            <PersonaCompararLink id={persona.id} />
          </div>
        ) : null}
      </PageHeader>

      <Tabs value={vista} onValueChange={(value) => setVista(vistaCodec.parse([value]) ?? 'resumen')}>
        <TabsList aria-label="Secciones del perfil">
          <TabsTrigger value="resumen">Resumen</TabsTrigger>
          <TabsTrigger value="votos">Votos</TabsTrigger>
          <TabsTrigger value="intervenciones">Intervenciones</TabsTrigger>
          <TabsTrigger value="asistencia">Asistencia</TabsTrigger>
        </TabsList>
        <TabsContent value="resumen">{persona ? <Resumen persona={persona} stats={stats.data} statsPending={stats.isPending} /> : <Skeleton className="h-64 w-full" />}</TabsContent>
        <TabsContent value="votos">{id && vista === 'votos' ? <Votos id={id} /> : null}</TabsContent>
        <TabsContent value="intervenciones">{id && vista === 'intervenciones' ? <Intervenciones id={id} /> : null}</TabsContent>
        <TabsContent value="asistencia">
          <div className="flex flex-col gap-6">
            <Asistencia stats={stats.data} pending={stats.isPending} />
            {id && vista === 'asistencia' ? <AsistenciaSesiones id={id} /> : null}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}

function PersonaCompararLink({ id }: { id: string }) {
  return (
    <Link to={`/analisis/comparar?personaId=${id}`} className="rounded-sm font-medium text-accent hover:underline">
      Comparar con otro diputado
    </Link>
  )
}
