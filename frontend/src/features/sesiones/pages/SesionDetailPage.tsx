import { useMemo } from 'react'
import { ChevronDown, Filter } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { IntervencionesExplorer } from '@/features/intervenciones/components/IntervencionesExplorer'
import { POR_PAGINA_SESION } from '@/features/intervenciones/links'
import { VotacionTitulo } from '@/features/votaciones/components/VotacionRow'
import type { AsistenciaDiarioFila, AsistenciaPersona, TemaResumen, VotacionResumen } from '@/shared/api/contracts'
import { TimeSeries } from '@/shared/charts'
import { QUORUM } from '@/shared/domain/votes'
import { codecs, usePageParam, useUrlParam } from '@/shared/filters'
import { isApiError } from '@/shared/lib/api'
import { cn } from '@/shared/lib/cn'
import { fmtDateLong, fmtDateTime, fmtDuration, fmtInt, fmtPct, fmtTime, isoToDate } from '@/shared/lib/format'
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
  ResultadoBadge,
  SearchInput,
  Select,
  Skeleton,
  Stat,
  Tabs,
  Titulo,
  TabsContent,
  TabsList,
  TabsTrigger,
  type Column,
  type SortState,
} from '@/shared/ui'
import { useReunion, useReunionAsistencia, useReunionAsistenciaDiario } from '../api/queries'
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

/** Página de la transcripción (orden de sesión) en la que cae la intervención número `orden`. */
const paginaDe = (orden: number | null | undefined) => Math.floor((Math.max(1, orden ?? 1) - 1) / POR_PAGINA_SESION) + 1

function Discursos({ reunionId, temas, votaciones, conDiario }: { reunionId: string; temas: TemaResumen[]; votaciones: VotacionResumen[]; conDiario: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const [temaId] = useUrlParam('tema', codecs.id, '')
  const [debateId] = useUrlParam('debate', codecs.int(1, 999_999_999), 0)
  const foco = searchParams.get('foco') ?? ''
  const conTurnos = useMemo(() => temas.filter((t) => t.intervenciones > 0), [temas])
  const tema = temas.find((t) => t.id === temaId)
  const porId = useMemo(() => new Map(votaciones.map((v) => [v.id, v])), [votaciones])

  // Temas de cada votación (la API los asigna con la misma regla que el debate de una votación).
  const temasDeVotacion = useMemo(() => {
    const map = new Map<number, TemaResumen[]>()
    for (const t of temas) for (const v of t.votaciones ?? []) map.set(v, [...(map.get(v) ?? []), t])
    return map
  }, [temas])
  const votacionesPorTema = useMemo(
    () => new Map(temas.map((t) => [t.id, (t.votaciones ?? []).flatMap((v) => (porId.has(v) ? [porId.get(v) as VotacionResumen] : []))])),
    [temas, porId],
  )
  const debate = debateId ? porId.get(debateId) : undefined

  const focoTemas = useMemo(() => {
    if (foco.startsWith('t:')) return { key: foco, temas: new Set([foco.slice(2)]) }
    if (foco.startsWith('v:')) return { key: foco, temas: new Set((temasDeVotacion.get(Number(foco.slice(2))) ?? []).map((t) => t.id)) }
    return null
  }, [foco, temasDeVotacion])

  /** Navegar el temario: la transcripción completa, en orden, en la página del tramo y con el tramo resaltado. */
  const irA = (key: string, orden: number | null) =>
    setSearchParams(
      () => {
        const next = new URLSearchParams({ vista: 'discursos', foco: key })
        const pagina = paginaDe(orden)
        if (pagina > 1) next.set('pagina', String(pagina))
        return next
      },
      { preventScrollReset: true },
    )
  const soloTema = (id: string) => setSearchParams(() => new URLSearchParams({ vista: 'discursos', tema: id }), { preventScrollReset: true })
  const soloDebate = (id: number) => setSearchParams(() => new URLSearchParams({ vista: 'discursos', debate: String(id) }), { preventScrollReset: true })
  const todo = () => setSearchParams(() => new URLSearchParams({ vista: 'discursos' }), { preventScrollReset: true })

  const nominales = votaciones.filter((v) => temasDeVotacion.has(v.id))
  const itemCls = (activo: boolean) => cn('flex w-full items-baseline justify-between gap-2 px-4 py-2 text-left hover:bg-surface-2', activo && 'bg-accent-soft font-medium text-accent')

  if (!conDiario) return <EmptyState title="Diario de sesiones no procesado" description="Todavía no tenemos el Diario de Sesiones de esta reunión, así que no hay discursos para mostrar." />
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
      <Card as="section" padding="flush" title="Temario" description="Tocá un tramo para ir a él en la transcripción. El filtro deja solo ese tramo." className="lg:sticky lg:top-20">
        <div className="max-h-[calc(100dvh-12rem)] overflow-y-auto py-1 text-sm">
          <button type="button" onClick={todo} aria-current={!foco && !temaId && !debateId} className={itemCls(!foco && !temaId && !debateId)}>
            <span>Toda la sesión</span>
            <span className="num shrink-0 text-xs text-ink-subtle">{fmtInt(conTurnos.reduce((sum, t) => sum + t.intervenciones, 0))}</span>
          </button>
          {nominales.length > 0 ? (
            <details open className="group border-y border-line">
              <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2 text-xs font-semibold tracking-wide text-ink-muted uppercase hover:bg-surface-2">
                Votaciones ({fmtInt(nominales.length)})
                <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <ul>
                {nominales.map((v) => {
                  const suyos = temasDeVotacion.get(v.id) ?? []
                  const primera = Math.min(...suyos.map((t) => t.primeraIntervencion ?? Number.MAX_SAFE_INTEGER))
                  const activo = foco === `v:${v.id}` || debateId === v.id
                  return (
                    <li key={v.id} className={cn('group/v relative', activo && 'bg-accent-soft')}>
                      <button type="button" onClick={() => irA(`v:${v.id}`, Number.isFinite(primera) ? primera : null)} aria-current={activo} className={cn(itemCls(false), 'flex-col items-stretch gap-1', activo && 'font-medium text-accent')}>
                        <span className="flex items-center gap-2 text-xs">
                          <span className="num text-ink-subtle">{fmtTime(v.fechaHora)}</span>
                          <ResultadoBadge resultado={v.resultado} />
                          <span className="num ml-auto text-ink-subtle">{fmtInt(suyos.reduce((s, t) => s + t.intervenciones, 0))}</span>
                        </span>
                        <span className="line-clamp-2">
                          <Titulo texto={v.titulo} />
                        </span>
                      </button>
                      <span className="flex gap-3 px-4 pb-2 text-xs">
                        <button type="button" onClick={() => soloDebate(v.id)} className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
                          <Filter className="size-3" aria-hidden /> Solo este debate
                        </button>
                        <PrefetchLink to={`/votaciones/${v.id}`} className="text-ink-muted hover:text-ink hover:underline">
                          Ver la votación
                        </PrefetchLink>
                      </span>
                    </li>
                  )
                })}
              </ul>
            </details>
          ) : null}
          <p className="px-4 pt-3 pb-1 text-xs font-semibold tracking-wide text-ink-muted uppercase">Temas</p>
          <ul>
            {conTurnos.map((t) => {
              const activo = foco === `t:${t.id}` || temaId === t.id || Boolean(focoTemas?.temas.has(t.id))
              return (
                <li key={t.id} className="group/t relative">
                  <button
                    type="button"
                    onClick={() => irA(`t:${t.id}`, t.primeraIntervencion)}
                    aria-current={activo}
                    className={cn(itemCls(activo), 'pr-10')}
                    style={{ paddingLeft: `${1 + Math.max(0, (t.nivel ?? 1) - 1) * 0.75}rem` }}
                  >
                    <span className="line-clamp-2">
                      {t.numero ? <span className="num text-ink-subtle">{t.numero} </span> : null}
                      {t.titulo ?? 'Sin título'}
                      {t.votaciones?.length ? <span className="ml-1 text-2xs text-accent" title="En este tramo se votó"> · votación</span> : null}
                    </span>
                    <span className="num shrink-0 text-xs text-ink-subtle">{fmtInt(t.intervenciones)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => soloTema(t.id)}
                    title="Ver solo este tema"
                    aria-label={`Ver solo el tema ${t.numero ?? ''}`}
                    className="absolute top-2 right-2 rounded-sm p-1 text-ink-subtle opacity-0 group-hover/t:opacity-100 hover:text-accent focus-visible:opacity-100"
                  >
                    <Filter className="size-3.5" aria-hidden />
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      </Card>
      <IntervencionesExplorer
        scope={debate ? { reunionId, votacionId: debate.id } : { reunionId }}
        conTema
        foco={focoTemas}
        votacionesPorTema={votacionesPorTema}
        onSoloTema={soloTema}
        votacionPorDefecto={debate?.id}
        ordenNatural="sesion"
        facetas
        votaciones={votaciones.filter((v) => v.tipo === 'NOMINAL')}
        hideSession
        hideDate
        title={debate ? <>Debate: <Titulo texto={debate.titulo} /></> : tema ? (tema.titulo ?? 'Tema') : 'Transcripción de la sesión'}
        description={
          debate ? (
            'Solo los tramos del diario en que se debatió esta votación, con el voto de cada orador.'
          ) : tema ? (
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
          ) : (
            'Todo lo que se dijo, en orden, incluidos los debates de cada votación. Pasá el mouse por un orador o un bloque para resaltar todas sus intervenciones.'
          )
        }
        actions={
          tema || debate ? (
            <button type="button" onClick={todo} className="rounded-sm text-sm font-medium text-accent hover:underline">
              Ver toda la sesión
            </button>
          ) : undefined
        }
      />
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
        <TabsContent value="discursos">{reunion && id && vista === 'discursos' ? <Discursos reunionId={id} temas={reunion.temas} votaciones={reunion.listaVotaciones} conDiario={conDiario} /> : null}</TabsContent>
        <TabsContent value="asistencia">{reunion && id && vista === 'asistencia' ? <Asistencia reunionId={id} resumen={reunion.asistenciaDiario} conDiario={conDiario} /> : null}</TabsContent>
      </Tabs>
    </div>
  )
}
