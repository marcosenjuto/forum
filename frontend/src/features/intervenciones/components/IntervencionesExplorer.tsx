import { Filter, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { sesionVotacionHref } from '@/features/sesiones/links'
import { useVotacionVotos } from '@/features/votaciones/api/queries'
import { useBlocColor } from '@/shared/api/catalog'
import type { OradorResumen, ValorVoto, VotacionResumen } from '@/shared/api/contracts'
import { VOTO_META } from '@/shared/domain/votes'
import { codecs, usePageParam, useUrlParam } from '@/shared/filters'
import { isApiError } from '@/shared/lib/api'
import { cn } from '@/shared/lib/cn'
import { fmtInt, fmtTime } from '@/shared/lib/format'
import { blocName, personName } from '@/shared/lib/names'
import { Button, Card, EmptyState, ErrorState, MultiSelect, Pagination, PrefetchLink, ResultadoBadge, SearchInput, Segmented, Select, Skeleton } from '@/shared/ui'
import { useIntervenciones, useOradores } from '../api/queries'
import { POR_PAGINA_SESION } from '../links'
import { terminosBusqueda } from '../texto'
import { IntervencionItem, type Resalte } from './IntervencionItem'

/** Qué conjunto de intervenciones se explora. No lo cambian los filtros. */
export interface ExplorerScope {
  reunionId?: string
  /** Solo el debate de esa votación (los temas del diario que le corresponden). */
  votacionId?: number
  /** Solo un tema del diario. */
  temaId?: string
  personaId?: string
  expediente?: string
}

export interface IntervencionesExplorerProps {
  scope: ExplorerScope
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  /** Orden por defecto: como ocurrió en la sesión (requiere `reunionId`) o las más recientes primero. */
  ordenNatural: 'sesion' | 'fecha'
  /** Facetas de oradores y bloques (quién habló). */
  facetas?: boolean
  /** Votaciones elegibles para cruzar con "cómo votó el orador" (las de la sesión). */
  votaciones?: readonly VotacionResumen[]
  /** Votación fija para ese cruce (el debate de una votación). */
  votacionFija?: { id: number; titulo: string }
  /** El tema se elige afuera (temario de la sesión) con el parámetro `tema`. */
  conTema?: boolean
  /** Tramo a resaltar sin filtrar (temario): sus intervenciones se marcan y se hace scroll al primero. */
  foco?: { key: string; temas: ReadonlySet<string> } | null
  /** Votaciones cuyo debate es cada tema: se muestran en el encabezado del tramo. */
  votacionesPorTema?: ReadonlyMap<string, readonly VotacionResumen[]>
  /** "Solo este tema" en el encabezado del tramo. */
  onSoloTema?: (temaId: string) => void
  /** Votación con la que se cruza el voto si no se eligió otra (el debate abierto). */
  votacionPorDefecto?: number
  hideSpeaker?: boolean
  hideSession?: boolean
  hideDate?: boolean
  limit?: number
  emptyTitle?: string
  emptyDescription?: string
  className?: string
}

const ORDENES = ['sesion', 'fecha', 'relevancia', 'palabras'] as const
type Orden = (typeof ORDENES)[number]
const ROLES = ['diputados', 'mesa'] as const
const VOTOS_FILTRO = ['AFIRMATIVO', 'NEGATIVO', 'ABSTENCION', 'AUSENTE'] as const satisfies readonly ValorVoto[]
const LECTURAS = ['resumida', 'completa'] as const
/** "Ocultar breves": interrupciones, "pido la palabra", llamados al orden. */
const MIN_BREVES = 25

const ROL_PARAM: Record<(typeof ROLES)[number], string[]> = { diputados: ['DIPUTADO'], mesa: ['PRESIDENTE', 'SECRETARIO', 'MINISTRO', 'OTRO'] }

function oradorKey(o: OradorResumen): string | null {
  return o.persona?.id ?? null
}

/**
 * Explorador de intervenciones, el mismo en todas partes (sesión, votación,
 * diputado, proyecto): búsqueda por palabra, quién habló, bloque, rol, cómo
 * votó el orador, tema y extensión, con el texto legible en el lugar. Los
 * filtros viven en la URL, así un enlace reproduce la vista exacta.
 */
export function IntervencionesExplorer({
  scope,
  title,
  description,
  actions,
  ordenNatural,
  facetas = false,
  votaciones,
  votacionFija,
  conTema = false,
  foco,
  votacionesPorTema,
  onSoloTema,
  votacionPorDefecto,
  hideSpeaker,
  hideSession,
  hideDate,
  limit = POR_PAGINA_SESION,
  emptyTitle = 'Sin intervenciones',
  emptyDescription = 'Ninguna intervención coincide con estos filtros.',
  className,
}: IntervencionesExplorerProps) {
  const colorOf = useBlocColor()
  const [page, setPage] = usePageParam()
  const [q, setQ] = useUrlParam('q', codecs.string, '')
  const [temaId] = useUrlParam('tema', codecs.id, '')
  const [oradores, setOradores] = useUrlParam<string[]>('orador', codecs.idArray, [])
  const [bloqueId, setBloqueId] = useUrlParam('bloque', codecs.id, '')
  const [rol, setRol] = useUrlParam('rol', codecs.optionalEnum(ROLES), '')
  const [voto, setVoto] = useUrlParam('voto', codecs.optionalEnum(VOTOS_FILTRO), '')
  const [votacionElegida, setVotacionElegida] = useUrlParam('votacion', codecs.int(1, 999_999_999), 0)
  const [breves, setBreves] = useUrlParam('breves', codecs.bool, true)
  const [orden, setOrden] = useUrlParam('orden', codecs.optionalEnum(ORDENES), '')
  const [lectura, setLectura] = useUrlParam('lectura', codecs.enumOf(LECTURAS), 'resumida')

  const buscando = q.trim().length >= 2
  const enSesion = Boolean(scope.reunionId)
  const natural: Orden = ordenNatural === 'sesion' && enSesion ? 'sesion' : 'fecha'
  const ordenEfectivo: Orden = orden === '' ? (buscando ? 'relevancia' : natural) : orden === 'relevancia' && !buscando ? natural : orden === 'sesion' && !enSesion ? 'fecha' : orden

  // Votación contra la que se cruza el voto del orador.
  const votacionRef = votacionFija?.id ?? (votaciones?.some((v) => v.id === votacionElegida) ? votacionElegida : (votacionPorDefecto ?? 0))
  const votacionRefTitulo = votacionFija?.titulo ?? votaciones?.find((v) => v.id === votacionRef)?.titulo ?? undefined
  const votos = useVotacionVotos(votacionRef || null)
  const votoDe = useMemo(() => new Map((votos.data ?? []).flatMap((v) => (v.persona ? [[v.persona.id, v.valor] as const] : []))), [votos.data])

  const temaFiltro = scope.temaId ?? (conTema && temaId ? temaId : undefined)
  const scopeParams = { reunionId: scope.reunionId, votacionId: scope.votacionId, personaId: scope.personaId, expediente: scope.expediente }
  const facetasQuery = useOradores({ ...scopeParams, temaId: temaFiltro }, facetas)
  const listaOradores = useMemo(() => facetasQuery.data ?? [], [facetasQuery.data])
  const bloques = useMemo(() => {
    const map = new Map<string, { id: string; nombre: string; turnos: number }>()
    for (const o of listaOradores) {
      if (!o.bloque) continue
      const prev = map.get(o.bloque.id)
      if (prev) prev.turnos += o.turnos
      else map.set(o.bloque.id, { id: o.bloque.id, nombre: o.bloque.nombre, turnos: o.turnos })
    }
    return [...map.values()].sort((a, b) => b.turnos - a.turnos)
  }, [listaOradores])

  // Con una persona fija se usa su endpoint, que resuelve también los ids antiguos (alias).
  const path = scope.personaId ? `/personas/${scope.personaId}/intervenciones` : '/intervenciones'
  const { data, isPending, isFetching, error, refetch } = useIntervenciones(
    {
      reunionId: scope.reunionId,
      votacionId: scope.votacionId,
      expediente: scope.expediente,
      temaId: temaFiltro,
      q: buscando ? q.trim() : undefined,
      personaId: oradores.length ? oradores : undefined,
      bloqueId: bloqueId || undefined,
      rol: rol ? ROL_PARAM[rol] : undefined,
      votoEn: voto && votacionRef ? votacionRef : undefined,
      voto: voto && votacionRef ? voto : undefined,
      minPalabras: breves ? undefined : MIN_BREVES,
      sort: ordenEfectivo === 'sesion' ? 'orden' : ordenEfectivo,
      order: ordenEfectivo === 'sesion' ? 'asc' : 'desc',
      page,
      limit,
    },
    true,
    path,
  )
  const terminos = useMemo(() => terminosBusqueda(buscando ? q : ''), [buscando, q])

  // Pasar el mouse por un orador o un bloque resalta todas sus intervenciones de la página.
  const [resalte, setResalte] = useState<Resalte | null>(null)
  const coincide = (item: { persona: { id: string } | null; bloque: { id: string } | null }) =>
    resalte !== null && (resalte.tipo === 'persona' ? item.persona?.id === resalte.id : item.bloque?.id === resalte.id)
  const resaltadas = data && resalte ? data.data.filter(coincide).length : 0

  // Al elegir un tramo en el temario: scroll a su primer encabezado en esta página (una vez por tramo y página).
  const scrolled = useRef<string | null>(null)
  useEffect(() => {
    if (!foco || !data) return
    const key = `${foco.key}:${data.meta.page}`
    if (scrolled.current === key) return
    const primero = data.data.find((i) => i.temaId && foco.temas.has(i.temaId))
    if (!primero) return
    scrolled.current = key
    document.getElementById(`t-${primero.temaId}`)?.scrollIntoView({ block: 'start', behavior: document.hidden ? 'auto' : 'smooth' })
  }, [foco, data])
  const sinTexto = isApiError(error) && error.status === 503

  const activos = (buscando ? 1 : 0) + (oradores.length ? 1 : 0) + (bloqueId ? 1 : 0) + (rol ? 1 : 0) + (voto ? 1 : 0) + (breves ? 0 : 1)
  const limpiar = () => {
    setQ('', { replace: true })
    setOradores([])
    setBloqueId('')
    setRol('')
    setVoto('')
    setBreves(true)
  }
  const toggleOrador = (id: string) => setOradores(oradores.includes(id) ? oradores.filter((o) => o !== id) : [...oradores, id])

  const opcionesOradores = useMemo(
    () =>
      listaOradores.flatMap((o) => {
        const id = oradorKey(o)
        return id && o.persona ? [{ value: id, label: personName(o.persona.nombreCompleto), hint: `${fmtInt(o.turnos)} ${o.turnos === 1 ? 'turno' : 'turnos'}`, color: colorOf(o.bloque) }] : []
      }),
    [listaOradores, colorOf],
  )

  return (
    <Card
      as="section"
      padding="flush"
      className={className}
      title={title}
      description={description}
      actions={actions}
      footer={data && data.meta.total > 0 ? <Pagination page={data.meta.page} pageSize={data.meta.limit} total={data.meta.total} onPageChange={setPage} itemsLabel="intervenciones" /> : undefined}
    >
      <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-end gap-3">
          <SearchInput label="Buscar palabras" value={q} onChange={(value) => setQ(value, { replace: true })} placeholder="palabra, &quot;frase exacta&quot;, -excluir" className="w-full sm:w-72" />
          {facetas && opcionesOradores.length > 0 ? (
            <MultiSelect<string> label="Quién habla" searchPlaceholder="Apellido…" className="w-56" options={opcionesOradores} value={oradores} onChange={setOradores} loading={facetasQuery.isPending} />
          ) : null}
          {facetas && bloques.length > 1 ? (
            <Select label="Bloque" className="w-52" placeholder="Todos" value={bloqueId || null} onChange={(v) => setBloqueId(v ?? '')} options={bloques.map((b) => ({ value: b.id, label: `${blocName(b.nombre)} (${fmtInt(b.turnos)})` }))} />
          ) : null}
          {!hideSpeaker ? (
            <Select
              label="Rol"
              className="w-44"
              placeholder="Todos"
              value={rol || null}
              onChange={(v) => setRol(v ?? '')}
              options={[
                { value: 'diputados', label: 'Diputados' },
                { value: 'mesa', label: 'Presidencia y otros' },
              ]}
            />
          ) : null}
          {votacionFija || (votaciones && votaciones.length > 0) ? (
            <>
              {!votacionFija && votaciones ? (
                <Select
                  label="Cruzar con la votación"
                  className="w-72"
                  placeholder="Elegí una votación…"
                  value={votacionRef || null}
                  onChange={(v) => {
                    setVotacionElegida(v ?? 0)
                    if (!v) setVoto('')
                  }}
                  options={votaciones.map((v) => ({ value: v.id, label: `${fmtTime(v.fechaHora)} · ${v.titulo ?? `Acta ${v.numero ?? v.id}`}`.slice(0, 90) }))}
                />
              ) : null}
              <Select
                label={votacionFija ? 'Cómo votó quien habla' : 'Cómo votó'}
                className="w-44"
                placeholder="Cualquier voto"
                disabled={!votacionRef}
                value={voto || null}
                onChange={(v) => setVoto(v ?? '')}
                options={VOTOS_FILTRO.map((v) => ({ value: v, label: VOTO_META[v].label }))}
              />
            </>
          ) : null}
          <Select<Orden>
            label="Orden"
            className="w-44"
            value={ordenEfectivo}
            onChange={(v) => setOrden(v ?? '')}
            options={[
              ...(enSesion ? [{ value: 'sesion' as const, label: 'Como ocurrió' }] : []),
              { value: 'fecha', label: 'Más recientes' },
              { value: 'relevancia', label: 'Relevancia', disabled: !buscando },
              { value: 'palabras', label: 'Más extensas' },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={!breves} onChange={(event) => setBreves(!event.target.checked)} className="size-4 accent-(--accent)" />
              Ocultar intervenciones breves (menos de {MIN_BREVES} palabras)
            </label>
            {activos > 0 ? (
              <Button variant="ghost" size="sm" onClick={limpiar} leadingIcon={<X className="size-3.5" aria-hidden />}>
                Limpiar filtros ({activos})
              </Button>
            ) : null}
          </div>
          <Segmented label="Lectura" size="sm" value={lectura} onChange={setLectura} options={[{ value: 'resumida', label: 'Resumida' }, { value: 'completa', label: 'Texto completo' }]} />
        </div>
        {facetas && listaOradores.length > 0 ? (
          <div className="flex flex-wrap gap-1.5" aria-label="Oradores más extensos (tocá para filtrar)">
            {listaOradores
              .filter((o) => o.persona)
              .slice(0, 14)
              .map((o) => {
                const id = oradorKey(o) as string
                const activo = oradores.includes(id)
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => toggleOrador(id)}
                    onMouseEnter={() => setResalte({ tipo: 'persona', id })}
                    onMouseLeave={() => setResalte(null)}
                    onFocus={() => setResalte({ tipo: 'persona', id })}
                    onBlur={() => setResalte(null)}
                    title={`${fmtInt(o.turnos)} turnos · ${fmtInt(o.palabras)} palabras`}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs transition-colors',
                      activo ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-ink hover:border-line-strong',
                    )}
                  >
                    <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: colorOf(o.bloque) }} />
                    {personName(o.persona?.nombreCompleto ?? o.oradorImpreso)}
                    <span className="num text-ink-subtle">{fmtInt(o.turnos)}</span>
                  </button>
                )
              })}
          </div>
        ) : null}
      </div>
      {sinTexto ? (
        <EmptyState title="La búsqueda de texto no está disponible" description="El servidor no tiene cargada la base de textos en este momento. Podés seguir filtrando sin escribir un texto." />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isPending ? (
        <div className="flex flex-col gap-4 p-5">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : data.data.length === 0 ? (
        <EmptyState
          title={emptyTitle}
          description={activos > 0 ? 'Ninguna intervención coincide con estos filtros.' : emptyDescription}
          action={
            activos > 0 ? (
              <Button variant="secondary" size="sm" onClick={limpiar}>
                Limpiar filtros
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <p className="border-b border-line px-4 py-2 text-xs text-ink-muted sm:px-5" aria-live="polite">
            {fmtInt(data.meta.total)} {data.meta.total === 1 ? 'intervención' : 'intervenciones'}
            {ordenEfectivo === 'sesion' ? ' en el orden en que ocurrieron' : ''}
            {votacionRef && votacionRefTitulo ? ' · junto a cada orador, su voto en la votación elegida' : ''}
            {resalte ? ` · ${fmtInt(resaltadas)} resaltadas en esta página` : ''}
          </p>
          <ol className={cn('divide-y divide-line transition-opacity', isFetching && 'opacity-60')}>
            {data.data.map((item, index) => (
              <li key={item.id}>
                {/* En orden de sesión, el tema es un encabezado de tramo (como en el diario) y no se repite en cada intervención. */}
                {ordenEfectivo === 'sesion' && item.tema && item.temaId !== data.data[index - 1]?.temaId ? (
                  <TramoHeader
                    temaId={item.temaId}
                    tema={item.tema}
                    enFoco={Boolean(item.temaId && foco?.temas.has(item.temaId))}
                    votaciones={item.temaId ? votacionesPorTema?.get(item.temaId) : undefined}
                    onSoloTema={conTema ? undefined : onSoloTema}
                  />
                ) : null}
                <IntervencionItem
                  item={item}
                  hideSpeaker={hideSpeaker}
                  hideSession={hideSession}
                  hideDate={hideDate}
                  hideTema={ordenEfectivo === 'sesion'}
                  terminos={terminos}
                  voto={votacionRef && item.persona ? (votoDe.get(item.persona.id) ?? null) : null}
                  votoContexto={votacionRefTitulo}
                  expanded={lectura === 'completa'}
                  resaltado={coincide(item)}
                  enFoco={Boolean(item.temaId && foco?.temas.has(item.temaId))}
                  onResalte={setResalte}
                />
              </li>
            ))}
          </ol>
        </>
      )}
    </Card>
  )
}

/** Encabezado de un tramo de la transcripción: el tema, las votaciones que se debatieron ahí y "solo este tema". */
function TramoHeader({
  temaId,
  tema,
  enFoco,
  votaciones,
  onSoloTema,
}: {
  temaId: string | null
  tema: string
  enFoco: boolean
  votaciones?: readonly VotacionResumen[]
  onSoloTema?: (temaId: string) => void
}) {
  return (
    <div
      id={temaId ? `t-${temaId}` : undefined}
      className={cn('flex scroll-mt-28 flex-col gap-1.5 border-b border-line bg-surface-2 px-4 py-2 sm:px-5', enFoco && 'border-l-4 border-l-accent bg-accent-soft')}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className={cn('line-clamp-2 text-xs font-semibold', enFoco ? 'text-accent' : 'text-ink-muted')} title={tema}>
          {tema}
        </h3>
        {temaId && onSoloTema ? (
          <button type="button" onClick={() => onSoloTema(temaId)} className="inline-flex shrink-0 items-center gap-1 rounded-sm text-xs font-medium text-accent hover:underline">
            <Filter className="size-3" aria-hidden /> Solo este tema
          </button>
        ) : null}
      </div>
      {votaciones && votaciones.length > 0 ? (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs" aria-label="Votaciones de este tramo">
          {votaciones.map((v) => (
            <li key={v.id} className="flex items-center gap-1.5">
              <PrefetchLink to={v.reunionId ? sesionVotacionHref(v.reunionId, v.id) : `/votaciones/${v.id}`} prefetchPath={`/votaciones/${v.id}`} className="font-medium text-ink hover:text-accent hover:underline">
                Votación {fmtTime(v.fechaHora)}
                {v.numero != null ? ` · Acta ${v.numero}` : ''}
              </PrefetchLink>
              <ResultadoBadge resultado={v.resultado} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
