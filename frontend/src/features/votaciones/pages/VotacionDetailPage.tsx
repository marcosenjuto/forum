import { ExternalLink, FileText, Video } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useBlocColor } from '@/shared/api/catalog'
import type { BloqueRef, ValorVoto, VotacionBloque, VotoDeVotacion } from '@/shared/api/contracts'
import { Hemiciclo, StackedShareBar, type HemicicloSeat } from '@/shared/charts'
import { METRICAS } from '@/shared/domain/metricas'
import { BANCAS, conteoSegments, QUORUM, VALORES_VOTO, VOTO_META } from '@/shared/domain/votes'
import { isApiError } from '@/shared/lib/api'
import { fmtDateTime, fmtInt, fmtPct, normalizeText } from '@/shared/lib/format'
import { blocName, blocShort, personName } from '@/shared/lib/names'
import { useNumericIdParam } from '@/shared/lib/params'
import {
  Badge,
  BlocChip,
  BloqueFuenteMark,
  buttonClass,
  Card,
  DataTable,
  ErrorState,
  MetricInfo,
  NotFoundState,
  PageHeader,
  PersonaCell,
  PrefetchLink,
  QuorumBadge,
  ResultadoBadge,
  SearchInput,
  Segmented,
  Select,
  Skeleton,
  Stat,
  VoteBadge,
  type Column,
  Titulo,
} from '@/shared/ui'
import { useHemiciclo, useVotacion, useVotacionVotos } from '../api/queries'
import { DebateDeVotacion } from '../components/DebateDeVotacion'

const POSICION: Record<string, string> = { AFIRMATIVO: 'A favor', NEGATIVO: 'En contra', ABSTENCION: 'Abstención', EMPATE: 'Dividido' }
export function VotacionDetailPage() {
  const id = useNumericIdParam()
  const colorOf = useBlocColor()
  const { data: votacion, isPending, error, refetch } = useVotacion(id)
  const votos = useVotacionVotos(id)
  const hemiciclo = useHemiciclo({ votacionId: id ?? undefined }, id !== null)
  const [colorear, setColorear] = useState<'voto' | 'bloque'>('voto')
  const [q, setQ] = useState('')
  const [valor, setValor] = useState<ValorVoto | null>(null)
  const [bloqueId, setBloqueId] = useState<string | null>(null)
  const [soloDisidentes, setSoloDisidentes] = useState(false)

  // `disidente` lo calcula la API (misma regla que en el perfil): true solo si votó A/N/Abs distinto a la mayoría de un bloque de 2 o más.
  const disidentes = useMemo(() => (votos.data ?? []).filter((v) => v.disidente === true), [votos.data])
  const posiciones = useMemo(() => new Map((votacion?.bloques ?? []).map((b) => [b.bloque.id, b])), [votacion])

  const seats = useMemo<HemicicloSeat[]>(() => {
    const data = hemiciclo.data
    if (!data) return []
    // Las bancas se agrupan por bloque (de mayor a menor) para que cada bloque forme una cuña.
    const orden = new Map(data.bloques.map((b, index) => [b.bloque?.id ?? '', index]))
    return [...data.bancas]
      .sort((a, b) => (orden.get(a.bloque?.id ?? '') ?? 999) - (orden.get(b.bloque?.id ?? '') ?? 999) || (a.valor ?? '').localeCompare(b.valor ?? ''))
      .map((banca) => ({
        id: banca.persona.id,
        label: personName(banca.persona.nombreCompleto),
        sublabel: `${blocName(banca.bloque?.nombre) || 'Sin bloque'} · ${banca.valor ? VOTO_META[banca.valor].label : 'Sin voto'}`,
        color: colorear === 'voto' ? (banca.valor ? VOTO_META[banca.valor].color : 'var(--line-strong)') : colorOf(banca.bloque),
        group: colorear === 'voto' ? (banca.valor ?? 'SIN') : (banca.bloque?.id ?? 'sin-bloque'),
        groupLabel: colorear === 'voto' ? (banca.valor ? VOTO_META[banca.valor].label : 'Sin voto') : blocShort(banca.bloque?.nombre) || 'Sin bloque',
      }))
  }, [hemiciclo.data, colorear, colorOf])

  const filas = useMemo(() => {
    const needle = normalizeText(q)
    return (votos.data ?? []).filter(
      (v) =>
        (valor === null || v.valor === valor) &&
        (bloqueId === null || v.bloque?.id === bloqueId) &&
        (!soloDisidentes || v.disidente === true) &&
        (needle === '' || normalizeText(`${v.persona?.nombreCompleto ?? ''} ${v.nombreImpreso ?? ''} ${v.distrito?.nombre ?? ''}`).includes(needle)),
    )
  }, [votos.data, q, valor, bloqueId, soloDisidentes])

  const bloquesOrdenados = useMemo(
    () => [...(votacion?.bloques ?? [])].sort((a, b) => b.afirmativos + b.negativos + b.abstenciones + b.ausentes - (a.afirmativos + a.negativos + a.abstenciones + a.ausentes)),
    [votacion],
  )

  const columnasBloque = useMemo<Column<VotacionBloque>[]>(
    () => [
      { id: 'bloque', header: 'Bloque', cell: (b) => <BlocChip bloque={b.bloque} size="sm" /> },
      { id: 'reparto', header: 'Cómo votó', width: '34%', cell: (b) => <StackedShareBar size="sm" showLegend={false} ariaLabel={`Votos de ${blocName(b.bloque.nombre)}`} segments={conteoSegments(b)} />, responsive: 'hidden sm:table-cell' },
      { id: 'af', header: 'A favor', numeric: true, cell: (b) => fmtInt(b.afirmativos) },
      { id: 'neg', header: 'En contra', numeric: true, cell: (b) => fmtInt(b.negativos) },
      { id: 'abs', header: 'Abst.', numeric: true, cell: (b) => fmtInt(b.abstenciones), responsive: 'hidden md:table-cell' },
      { id: 'aus', header: 'Ausentes', numeric: true, cell: (b) => fmtInt(b.ausentes), responsive: 'hidden md:table-cell' },
      { id: 'posicion', header: 'Posición', cell: (b) => (b.posicionMayoritaria ? POSICION[b.posicionMayoritaria] : '—'), responsive: 'hidden lg:table-cell' },
      { id: 'rice', header: METRICAS.rice.short, info: <MetricInfo metrica="rice" />, numeric: true, cell: (b) => fmtPct(b.rice, 1) },
    ],
    [],
  )

  const columnasVoto = useMemo<Column<VotoDeVotacion>[]>(
    () => [
      {
        id: 'persona',
        header: 'Diputado/a',
        cell: (v) => (
          <span className="flex items-center gap-2">
            <PersonaCell persona={v.persona} fallback={v.nombreImpreso} distrito={v.distrito} />
            {v.disidente === true ? <Badge tone="warn">distinto a su bloque</Badge> : null}
          </span>
        ),
      },
      {
        id: 'bloque',
        header: 'Bloque en ese momento',
        responsive: 'hidden sm:table-cell',
        cell: (v) => (
          <span className="flex flex-wrap items-center gap-1.5">
            <BlocChip bloque={v.bloque} size="sm" fallback={v.bloqueImpreso ?? 'Sin bloque'} />
            <BloqueFuenteMark fuente={v.bloqueFuente} impreso={v.bloqueImpresoRef} padron={v.bloquePadronRef} />
          </span>
        ),
      },
      { id: 'valor', header: 'Voto', cell: (v) => <VoteBadge voto={v.valor} /> },
    ],
    [],
  )

  if (id === null || (isApiError(error) && error.isNotFound)) return <NotFoundState title="No encontramos esa votación" description="Puede que el enlace esté incompleto." />
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />

  const presentes = votacion?.presentes ?? null
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[{ label: 'Votaciones', to: '/votaciones' }, { label: votacion ? `Acta ${votacion.numero ?? votacion.id}` : '…' }]}
        eyebrow={votacion ? `Período ${votacion.periodo} · Reunión ${votacion.reunionNo}${votacion.numero != null ? ` · Acta ${votacion.numero}` : ''}` : undefined}
        title={isPending ? <Skeleton className="h-10 w-full max-w-2xl" /> : <Titulo className="text-balance" texto={votacion.titulo} />}
        lede={
          votacion ? (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-2 text-base">
              <ResultadoBadge resultado={votacion.resultado} />
              <QuorumBadge quorum={votacion.quorum} />
              <span className="num">{fmtDateTime(votacion.fechaHora)}</span>
              {votacion.tipoMayoria ? (
                <span>
                  Mayoría: {votacion.tipoMayoria}
                  {votacion.baseMayoria ? ` de ${votacion.baseMayoria.toLowerCase()}` : ''}
                </span>
              ) : null}
            </span>
          ) : undefined
        }
        actions={
          votacion ? (
            <div className="flex flex-wrap gap-2">
              {votacion.fuenteUrl ? (
                <a href={votacion.fuenteUrl} target="_blank" rel="noreferrer noopener" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
                  <ExternalLink className="size-3.5" aria-hidden /> Acta oficial
                </a>
              ) : null}
              {votacion.pdfUrl ? (
                <a href={votacion.pdfUrl} target="_blank" rel="noreferrer noopener" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
                  <FileText className="size-3.5" aria-hidden /> PDF
                </a>
              ) : null}
              {votacion.videoUrl ? (
                <a href={votacion.videoUrl} target="_blank" rel="noreferrer noopener" className={buttonClass({ variant: 'ghost', size: 'sm' })}>
                  <Video className="size-3.5" aria-hidden /> Video
                </a>
              ) : null}
            </div>
          ) : undefined
        }
      >
        {votacion ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
            {votacion.reunionId ? (
              <PrefetchLink to={`/sesiones/${votacion.reunionId}`} className="rounded-sm font-medium text-accent hover:underline">
                Ver la sesión completa
              </PrefetchLink>
            ) : null}
            {votacion.presidente.nombre ? <span>Presidió: {votacion.presidente.persona ? <PrefetchLink to={`/diputados/${votacion.presidente.persona.id}`} className="hover:underline">{personName(votacion.presidente.nombre)}</PrefetchLink> : personName(votacion.presidente.nombre)}</span> : null}
            {votacion.ordenDia ? <span>Orden del Día {votacion.ordenDia}</span> : null}
            {votacion.observaciones ? <span>Obs.: {votacion.observaciones}</span> : null}
          </div>
        ) : null}
      </PageHeader>

      <Card as="section" title="Totales oficiales del acta">
        {isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="A favor" value={<span className="text-vote-afirmativo-ink">{fmtInt(votacion.afirmativos)}</span>} />
              <Stat label="En contra" value={<span className="text-vote-negativo-ink">{fmtInt(votacion.negativos)}</span>} />
              <Stat label="Abstenciones" value={fmtInt(votacion.abstenciones)} />
              <Stat label="Ausentes" value={fmtInt(votacion.ausentes)} />
              <Stat label="Presentes" value={fmtInt(presentes)} hint={presentes != null ? `quórum: ${QUORUM} de ${BANCAS}` : 'el acta no lo informa'} />
              <Stat label="Margen" value={votacion.margen != null ? fmtInt(votacion.margen) : '—'} hint="afirmativos − negativos" />
            </div>
            {votacion.afirmativos != null ? <StackedShareBar size="lg" showLegend showValues ariaLabel="Reparto de los votos" segments={conteoSegments(votacion)} /> : <p className="text-sm text-ink-muted">El acta de esta votación no publica los totales.</p>}
          </div>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
        <Card
          as="section"
          title="El recinto en esta votación"
          description="Cada punto es una banca; las bancas de un mismo bloque están juntas."
          actions={<Segmented label="Colorear por" size="sm" value={colorear} onChange={setColorear} options={[{ value: 'voto', label: 'Por voto' }, { value: 'bloque', label: 'Por bloque' }]} />}
        >
          <Hemiciclo
            seats={seats}
            total={hemiciclo.data?.total}
            loading={hemiciclo.isPending}
            error={hemiciclo.error}
            onRetry={() => void hemiciclo.refetch()}
            ariaLabel="Hemiciclo con el voto de cada banca"
            center={votacion ? <ResultadoBadge resultado={votacion.resultado} /> : undefined}
          />
        </Card>
        <Card as="section" padding="flush" title={`Votaron distinto a su bloque (${fmtInt(disidentes.length)})`} description="Diputados que votaron a favor, en contra o se abstuvieron distinto a la mayoría de su bloque. No cuentan las ausencias, los bloques de un solo integrante ni los que quedaron empatados.">
          {votos.isPending ? (
            <Skeleton className="m-4 h-40 sm:m-5" />
          ) : disidentes.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-ink-muted sm:px-5 sm:pb-5">Nadie rompió con su bloque en esta votación.</p>
          ) : (
            // Sangrado: la lista ocupa todo el ancho de la tarjeta y lleva su propio padding, así la barra queda
            // pegada al borde y el anillo de los avatares no se recorta. En dos columnas (xl) llena el alto que
            // marca el hemiciclo en vez de cortarse a 26rem y dejar un hueco abajo.
            <div className="xl:relative xl:h-full">
              <ul className="scroll-fade flex max-h-[26rem] flex-col gap-3 px-4 pt-1 pb-4 sm:px-5 sm:pb-5 xl:absolute xl:inset-0 xl:max-h-none">
                {disidentes.map((v) => (
                  <li key={v.persona?.id ?? v.nombreImpreso} className="flex items-center justify-between gap-3">
                    <PersonaCell persona={v.persona} fallback={v.nombreImpreso} bloque={v.bloque} />
                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      <VoteBadge voto={v.valor} />
                      <span className="text-2xs text-ink-subtle">bloque: {POSICION[posiciones.get(v.bloque?.id ?? '')?.posicionMayoritaria ?? ''] ?? '—'}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>

      {votacion ? <DebateDeVotacion votacion={votacion} /> : null}

      <Card as="section" padding="flush" title="Cómo votó cada bloque">
        <DataTable caption="Votos por bloque" columns={columnasBloque} rows={votacion ? bloquesOrdenados : undefined} rowKey={(b) => b.bloque.id} loading={isPending} dense maxHeight="30rem" empty="El acta no permite desagregar por bloque." />
      </Card>

      {votacion && votacion.expedientes.length > 0 ? (
        <Card as="section" title="Expedientes tratados">
          <ul className="flex flex-col gap-2 text-sm">
            {votacion.expedientes.map((e) => (
              <li key={e.expediente} className="flex flex-wrap items-baseline gap-x-3">
                <span className="num font-medium text-ink">{e.expediente}</span>
                {e.proyecto ? (
                  <PrefetchLink to={`/proyectos/${e.proyecto.id}`} className="rounded-sm text-accent hover:underline">
                    {e.proyecto.tipo}: <Titulo texto={e.proyecto.titulo} />
                  </PrefetchLink>
                ) : (
                  <span className="text-ink-subtle">sin proyecto vinculado en los datos</span>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card as="section" padding="flush" title="Voto por voto" description={`${fmtInt(filas.length)} de ${fmtInt(votos.data?.length ?? 0)} filas del acta.`}>
        <div className="flex flex-wrap items-end gap-3 border-b border-line px-4 py-3 sm:px-5">
          <SearchInput label="Buscar diputado o distrito" value={q} onChange={setQ} delayMs={120} placeholder="Apellido…" className="w-full sm:w-60" />
          <Select<ValorVoto> label="Voto" placeholder="Todos" className="w-40" value={valor} onChange={setValor} options={VALORES_VOTO.map((v) => ({ value: v, label: VOTO_META[v].label }))} />
          <Select
            label="Bloque"
            placeholder="Todos"
            className="w-56"
            value={bloqueId}
            onChange={setBloqueId}
            options={bloquesOrdenados.map((b: { bloque: BloqueRef }) => ({ value: b.bloque.id, label: blocName(b.bloque.nombre) }))}
          />
          <label className="flex h-9 items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={soloDisidentes} onChange={(event) => setSoloDisidentes(event.target.checked)} className="size-4 accent-(--accent)" />
            Solo votos disidentes
          </label>
        </div>
        <DataTable
          caption="Voto de cada diputado"
          columns={columnasVoto}
          rows={votos.data ? filas : undefined}
          rowKey={(v) => v.persona?.id ?? `impreso:${v.nombreImpreso}`}
          loading={votos.isPending}
          error={votos.error}
          onRetry={() => void votos.refetch()}
          dense
          maxHeight="38rem"
          empty="Ningún voto coincide con estos filtros."
        />
      </Card>
    </div>
  )
}
