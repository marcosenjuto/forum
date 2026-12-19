import { useMemo } from 'react'
import { IntervencionItem } from '@/features/intervenciones/components/IntervencionItem'
import { VotacionTitulo } from '@/features/votaciones/components/VotacionRow'
import { useBlocColor } from '@/shared/api/catalog'
import type { AsistenciaDiarioFila, AsistenciaPersona, TemaResumen, VotacionResumen } from '@/shared/api/contracts'
import { TimeSeries } from '@/shared/charts'
import { QUORUM } from '@/shared/domain/votes'
import { codecs, usePageParam, useUrlParam } from '@/shared/filters'
import { isApiError } from '@/shared/lib/api'
import { cn } from '@/shared/lib/cn'
import { fmtDateLong, fmtDateTime, fmtDuration, fmtInt, fmtPct, fmtTime, isoToDate } from '@/shared/lib/format'
import { personName } from '@/shared/lib/names'
import { useIdParam } from '@/shared/lib/params'
import {
  Badge,
  BlocChip,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  NotFoundState,
  PageHeader,
  Pagination,
  PersonaCell,
  PrefetchLink,
  SearchInput,
  Select,
  Skeleton,
  Stat,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type Column,
  type SortState,
} from '@/shared/ui'
import { useReunion, useReunionAsistencia, useReunionAsistenciaDiario, useReunionIntervenciones } from '../api/queries'
import { estadoLabel, sesionTitulo } from '../estados'

const VISTAS = ['votaciones', 'discursos', 'asistencia'] as const
const vistaCodec = codecs.enumOf(VISTAS)

function Votaciones({ votaciones }: { votaciones: VotacionResumen[] }) {
  // Cada votación de la reunión ya trae sus presentes: la serie de quórum sale de ahí, sin otra consulta.
  const serie = useMemo(
    () => [{ id: 'presentes', label: 'Presentes en cada votación', color: 'var(--accent)', points: votaciones.map((v) => ({ x: isoToDate(v.fechaHora), y: v.presentes })) }],
    [votaciones],
  )
  const columns = useMemo<Column<VotacionResumen>[]>(
    () => [
      { id: 'hora', header: 'Hora', numeric: true, width: '5rem', cell: (v) => fmtTime(v.fechaHora) },
      { id: 'titulo', header: 'Votación', cell: (v) => <VotacionTitulo votacion={v} /> },
      { id: 'presentes', header: 'Presentes', numeric: true, cell: (v) => <span className={v.quorum === false ? 'font-semibold text-danger' : undefined}>{fmtInt(v.presentes)}</span> },
    ],
    [],
  )
  if (votaciones.length === 0) return <EmptyState title="Sin votaciones nominales" description="En esta reunión no se registraron votaciones nominales." />
  return (
    <div className="flex flex-col gap-6">
      {votaciones.length > 1 ? (
        <Card as="section" title="Presentes a lo largo de la sesión" description={`Cuánta gente había en el recinto en cada votación. El quórum son ${QUORUM} presentes.`}>
          <TimeSeries
            series={serie}
            height={220}
            yFormat={(v) => fmtInt(v)}
            xFormat={(x) => fmtTime(x)}
            referenceLines={[{ value: QUORUM, label: `Quórum (${QUORUM})` }]}
            showLegend={false}
            ariaLabel="Presentes en cada votación de la sesión"
          />
        </Card>
      ) : null}
      <Card as="section" padding="flush" title={`Votaciones (${fmtInt(votaciones.length)})`}>
        <DataTable caption="Votaciones de la sesión" columns={columns} rows={votaciones} rowKey={(v) => v.id} />
      </Card>
    </div>
  )
}

function Discursos({ reunionId, temas, conDiario }: { reunionId: string; temas: TemaResumen[]; conDiario: boolean }) {
  const colorOf = useBlocColor()
  const [temaId, setTemaId] = useUrlParam('tema', codecs.id, '')
  const [page, setPage] = usePageParam()
  const [q, setQ] = useUrlParam('q', codecs.string, '')
  const conTurnos = useMemo(() => temas.filter((t) => t.intervenciones > 0), [temas])
  const tema = temas.find((t) => t.id === temaId)
  const { data, isPending, isFetching, error, refetch } = useReunionIntervenciones(
    reunionId,
    // Sin búsqueda se lee en el orden en que ocurrió (`sort=orden`); con búsqueda, por relevancia.
    { temaId: temaId || undefined, q: q.length >= 2 ? q : undefined, sort: q.length >= 2 ? undefined : 'orden', page, limit: 50 },
    conDiario,
  )
  const items = useMemo(() => data?.data ?? [], [data])
  const oradores = useMemo(() => {
    const map = new Map<string, { item: (typeof items)[number]; turnos: number; palabras: number }>()
    for (const item of items) {
      const key = item.persona?.id ?? item.oradorImpreso
      const prev = map.get(key)
      if (prev) {
        prev.turnos += 1
        prev.palabras += item.palabras
      } else map.set(key, { item, turnos: 1, palabras: item.palabras })
    }
    return [...map.values()].sort((a, b) => b.palabras - a.palabras)
  }, [items])

  if (!conDiario) return <EmptyState title="Diario de sesiones no procesado" description="Todavía no tenemos el Diario de Sesiones de esta reunión, así que no hay discursos para mostrar." />
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
      <Card as="section" padding="flush" title="Temario" description="Elegí un tema para ver quiénes hablaron.">
        <ul className="max-h-[36rem] overflow-y-auto py-1 text-sm">
          <li>
            <button type="button" onClick={() => setTemaId('')} className={cn('flex w-full items-baseline justify-between gap-2 px-4 py-2 text-left hover:bg-surface-2', temaId === '' && 'bg-accent-soft font-medium text-accent')}>
              <span>Toda la sesión</span>
            </button>
          </li>
          {conTurnos.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => setTemaId(t.id)}
                aria-current={t.id === temaId}
                className={cn('flex w-full items-baseline justify-between gap-2 px-4 py-2 text-left hover:bg-surface-2', t.id === temaId && 'bg-accent-soft font-medium text-accent')}
                style={{ paddingLeft: `${1 + Math.max(0, (t.nivel ?? 1) - 1) * 0.75}rem` }}
              >
                <span className="line-clamp-2">
                  {t.numero ? <span className="num text-ink-subtle">{t.numero} </span> : null}
                  {t.titulo ?? 'Sin título'}
                </span>
                <span className="num shrink-0 text-xs text-ink-subtle">{fmtInt(t.intervenciones)}</span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <Card
        as="section"
        padding="flush"
        title={tema ? (tema.titulo ?? 'Tema') : 'Discursos de la sesión'}
        description={
          tema ? (
            <span className="flex flex-wrap gap-x-3">
              {tema.ordenDia ? <span>Orden del Día {tema.ordenDia}</span> : null}
              {tema.expedientes.map((e) =>
                e.proyectoId ? (
                  <PrefetchLink key={e.expediente} to={`/proyectos/${e.proyectoId}`} className="num text-accent hover:underline">
                    {e.expediente}
                  </PrefetchLink>
                ) : (
                  <span key={e.expediente} className="num">{e.expediente}</span>
                ),
              )}
            </span>
          ) : undefined
        }
        footer={data ? <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} onPageChange={setPage} itemsLabel="intervenciones" /> : undefined}
      >
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:px-5">
          <SearchInput label="Buscar en los discursos de esta sesión" value={q} onChange={(value) => setQ(value, { replace: true })} placeholder="palabra o &quot;frase exacta&quot;" className="w-full sm:w-96" />
          {oradores.length > 0 ? (
            <div className="flex flex-wrap gap-1.5" aria-label="Oradores de esta página">
              {oradores.slice(0, 24).map(({ item, turnos, palabras }) => {
                const nombre = item.persona ? personName(item.persona.nombreCompleto) : item.oradorImpreso
                const chip = (
                  <>
                    <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: colorOf(item.bloque) }} />
                    {nombre}
                    <span className="num text-ink-subtle">{fmtInt(turnos)}</span>
                  </>
                )
                const cls = 'inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2 py-0.5 text-xs text-ink'
                return item.persona ? (
                  <PrefetchLink key={item.persona.id} to={`/diputados/${item.persona.id}`} className={`${cls} hover:border-line-strong`} title={`${fmtInt(turnos)} turnos · ${fmtInt(palabras)} palabras`}>
                    {chip}
                  </PrefetchLink>
                ) : (
                  <span key={item.oradorImpreso} className={cls} title={`${fmtInt(turnos)} turnos · ${fmtInt(palabras)} palabras`}>
                    {chip}
                  </span>
                )
              })}
            </div>
          ) : null}
        </div>
        {error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : isPending ? (
          <div className="flex flex-col gap-4 p-5">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
        ) : items.length === 0 ? (
          <EmptyState title="Sin intervenciones" description="No hay intervenciones para este tema o búsqueda." />
        ) : (
          <ol className={cn('divide-y divide-line transition-opacity', isFetching && 'opacity-60')}>
            {items.map((item) => (
              <li key={item.id}>
                <IntervencionItem item={item} hideSession />
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  )
}

function Asistencia({ reunionId, resumen, conDiario }: { reunionId: string; resumen: { estado: string; personas: number }[]; conDiario: boolean }) {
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
    <div className="flex flex-col gap-6">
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

export function SesionDetailPage() {
  const id = useIdParam()
  const { data: reunion, isPending, error, refetch } = useReunion(id)
  const [vista, setVista] = useUrlParam('vista', vistaCodec, 'votaciones')

  if (id === null || (isApiError(error) && error.isNotFound)) return <NotFoundState title="No encontramos esa sesión" description="Puede que el enlace esté incompleto." />
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />

  const stats = reunion?.stats
  const conDiario = reunion?.diario != null
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[{ label: 'Sesiones', to: '/sesiones' }, { label: reunion ? sesionTitulo(reunion) : '…' }]}
        eyebrow={reunion ? `Período ${reunion.periodo} · Reunión ${reunion.reunionNo}` : undefined}
        title={isPending ? <Skeleton className="h-10 w-96 max-w-full" /> : `${reunion.diario?.tipoImpreso ?? sesionTitulo(reunion)}`}
        lede={reunion ? `${fmtDateLong(reunion.inicio)} · de ${fmtTime(reunion.inicio)} a ${reunion.fin ? fmtDateTime(reunion.fin) : 's/d'}` : undefined}
      >
        {/* La API todavía no publica la URL del diario (fuenteUrl es null): el enlace aparece solo cuando exista. */}
        {reunion?.diario?.fuenteUrl ? (
          <a href={reunion.diario.fuenteUrl} target="_blank" rel="noreferrer" className="text-sm font-medium text-accent hover:underline">
            Diario de Sesiones oficial (PDF)
          </a>
        ) : null}
      </PageHeader>
      <Card as="section">
        {isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : (
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Votaciones" value={fmtInt(reunion.votaciones)} hint={stats ? `${fmtInt(stats.votacionesNominales)} nominales` : undefined} />
            <Stat label="Presentes (mediana)" value={fmtInt(stats?.presentesMediana)} hint={stats?.presentesMin != null ? `entre ${fmtInt(stats.presentesMin)} y ${fmtInt(stats.presentesMax)}` : 'sin votaciones nominales'} />
            <Stat
              label="Quórum"
              value={!stats || stats.votacionesNominales === 0 ? '—' : stats.sinQuorum ? 'Se perdió' : 'Siempre'}
              hint={
                !stats || stats.votacionesNominales === 0
                  ? undefined
                  : stats.sinQuorum
                    ? `${fmtInt(stats.votacionesSinQuorum)} ${stats.votacionesSinQuorum === 1 ? 'votación registrada' : 'votaciones registradas'} sin quórum`
                    : 'ningún acta registra falta de quórum'
              }
            />
            <Stat label="Duración de las votaciones" value={fmtDuration(stats?.duracionMin)} hint="de la primera a la última" />
            <Stat label="Intervenciones" value={conDiario ? fmtInt(reunion.intervenciones) : '—'} hint={conDiario ? `${fmtInt(reunion.diario?.paginas)} páginas de diario` : 'diario no procesado'} />
            <Stat label="Ausentes y licencias" value={conDiario ? fmtInt(reunion.asistenciaDiario.filter((a) => a.estado !== 'PRESENTE').reduce((s, a) => s + a.personas, 0)) : '—'} hint="según el diario" />
          </div>
        )}
      </Card>

      <Tabs value={vista} onValueChange={(value) => setVista(vistaCodec.parse([value]) ?? 'votaciones')}>
        <TabsList aria-label="Secciones de la sesión">
          <TabsTrigger value="votaciones">Votaciones</TabsTrigger>
          <TabsTrigger value="discursos">Discursos</TabsTrigger>
          <TabsTrigger value="asistencia">Asistencia</TabsTrigger>
        </TabsList>
        <TabsContent value="votaciones">{reunion && id ? <Votaciones votaciones={reunion.listaVotaciones} /> : <Skeleton className="h-64 w-full" />}</TabsContent>
        <TabsContent value="discursos">{reunion && id && vista === 'discursos' ? <Discursos reunionId={id} temas={reunion.temas} conDiario={conDiario} /> : null}</TabsContent>
        <TabsContent value="asistencia">{reunion && id && vista === 'asistencia' ? <Asistencia reunionId={id} resumen={reunion.asistenciaDiario} conDiario={conDiario} /> : null}</TabsContent>
      </Tabs>
    </div>
  )
}
