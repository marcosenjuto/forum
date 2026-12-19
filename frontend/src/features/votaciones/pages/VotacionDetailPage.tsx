import { useMemo, useState } from 'react'
import { useBlocColor } from '@/shared/api/catalog'
import type { BloqueRef, ValorVoto, VotacionBloque, VotoDeVotacion } from '@/shared/api/contracts'
import { Hemiciclo, StackedShareBar, type HemicicloSeat } from '@/shared/charts'
import { METRICAS } from '@/shared/domain/metricas'
import { conteoSegments, VALORES_VOTO, VOTO_META } from '@/shared/domain/votes'
import { isApiError } from '@/shared/lib/api'
import { fmtInt, fmtPct, normalizeText } from '@/shared/lib/format'
import { blocName, blocShort, personName } from '@/shared/lib/names'
import { useToggleSelection } from '@/shared/lib/hooks'
import { useNumericIdParam } from '@/shared/lib/params'
import {
  Badge,
  BlocChip,
  BloqueFuenteMark,
  Card,
  DataTable,
  ErrorState,
  MetricInfo,
  NotFoundState,
  PageHeader,
  PersonaCell,
  PrefetchLink,
  ResultadoBadge,
  SearchInput,
  Segmented,
  Select,
  Skeleton,
  VoteBadge,
  type Column,
  Titulo,
} from '@/shared/ui'
import { DiputadoPanel } from '@/features/diputados/components/DiputadoPanel'
import { useHemiciclo, useVotacion, useVotacionVotos } from '../api/queries'
import { DebateDeVotacion } from '../components/DebateDeVotacion'
import { DisidentesCard } from '../components/DisidentesCard'
import { VotacionMeta } from '../components/VotacionMeta'
import { VotacionTotales } from '../components/VotacionTotales'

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
  // Banca elegida en el hemiciclo (o fila de la lista): reemplaza la lista de la derecha por el panel del diputado.
  const seleccion = useToggleSelection<string>()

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
        voto: banca.valor,
        bloque: banca.bloque,
        color: colorear === 'voto' ? (banca.valor ? VOTO_META[banca.valor].color : 'var(--line-strong)') : colorOf(banca.bloque),
        group: colorear === 'voto' ? (banca.valor ?? 'SIN') : (banca.bloque?.id ?? 'sin-bloque'),
        groupLabel: colorear === 'voto' ? (banca.valor ? VOTO_META[banca.valor].label : 'Sin voto') : blocShort(banca.bloque?.nombre) || 'Sin bloque',
      }))
  }, [hemiciclo.data, colorear, colorOf])

  const elegido = useMemo(() => {
    const personaId = seleccion.selected
    if (personaId === null) return null
    const voto = votos.data?.find((v) => v.persona?.id === personaId)
    const banca = hemiciclo.data?.bancas.find((b) => b.persona.id === personaId)
    const persona = voto?.persona ?? banca?.persona
    if (!persona) return null
    const bloque = voto ? voto.bloque : (banca?.bloque ?? null)
    return {
      personaId,
      nombre: personName(persona.nombreCompleto),
      bloque,
      distrito: voto?.distrito ?? banca?.distrito ?? null,
      voto: {
        valor: voto?.valor ?? banca?.valor ?? null,
        posicionBloque: bloque ? posiciones.get(bloque.id)?.posicionMayoritaria : null,
        disidente: voto?.disidente ?? null,
      },
    }
  }, [seleccion.selected, votos.data, hemiciclo.data, posiciones])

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

  return (
    <div className="flex flex-col gap-4">
      {/* Sin migas: el renglón de metadatos ya enlaza la sesión y la navegación principal lleva a Votaciones. */}
      <PageHeader compact title={isPending ? <Skeleton className="h-10 w-full max-w-2xl" /> : <Titulo className="text-balance" texto={votacion.titulo} />}>
        {votacion ? <VotacionMeta votacion={votacion} /> : <Skeleton className="h-5 w-full max-w-xl" />}
      </PageHeader>

      <VotacionTotales votacion={votacion} />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
        <Card as="section">
          <Hemiciclo
            seats={seats}
            total={hemiciclo.data?.total}
            loading={hemiciclo.isPending}
            error={hemiciclo.error}
            onRetry={() => void hemiciclo.refetch()}
            ariaLabel="Hemiciclo con el voto de cada banca"
            center={votacion ? <ResultadoBadge resultado={votacion.resultado} /> : undefined}
            selectedId={seleccion.selected}
            onSeatClick={(seat) => seleccion.toggle(String(seat.id))}
            onDeselect={seleccion.clear}
            toolbar={<Segmented label="Colorear por" size="sm" value={colorear} onChange={setColorear} options={[{ value: 'voto', label: 'Por voto' }, { value: 'bloque', label: 'Por bloque' }]} />}
          />
        </Card>
        {elegido ? (
          <Card as="div">
            <DiputadoPanel
              key={elegido.personaId}
              {...elegido}
              anio={votacion ? new Date(votacion.fechaHora).getFullYear() : undefined}
              volverA="Votaron distinto a su bloque"
              onClose={seleccion.clear}
            />
          </Card>
        ) : (
          <DisidentesCard
            disidentes={disidentes}
            loading={votos.isPending}
            posicionDe={(bloqueId) => posiciones.get(bloqueId ?? '')?.posicionMayoritaria}
            selectedId={seleccion.selected}
            onSelect={seleccion.select}
          />
        )}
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
