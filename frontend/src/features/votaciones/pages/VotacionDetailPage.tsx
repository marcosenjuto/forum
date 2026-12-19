import { useMemo, useState } from 'react'
import type { BloqueRef, ValorVoto, VotacionBloque, VotoDeVotacion } from '@/shared/api/contracts'
import { StackedShareBar } from '@/shared/charts'
import { METRICAS } from '@/shared/domain/metricas'
import { conteoSegments, VALORES_VOTO, VOTO_META } from '@/shared/domain/votes'
import { isApiError } from '@/shared/lib/api'
import { fmtInt, fmtPct, normalizeText } from '@/shared/lib/format'
import { blocName } from '@/shared/lib/names'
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
  SearchInput,
  Select,
  Skeleton,
  VoteBadge,
  type Column,
  Titulo,
} from '@/shared/ui'
import { useVotacion, useVotacionVotos } from '../api/queries'
import { DebateDeVotacion } from '../components/DebateDeVotacion'
import { GrupoVotaciones } from '../components/GrupoVotaciones'
import { VotacionMeta } from '../components/VotacionMeta'
import { VotacionRecinto } from '../components/VotacionRecinto'
import { VotacionTotales } from '../components/VotacionTotales'

const POSICION: Record<string, string> = { AFIRMATIVO: 'A favor', NEGATIVO: 'En contra', ABSTENCION: 'Abstención', EMPATE: 'Dividido' }
export function VotacionDetailPage() {
  const id = useNumericIdParam()
  const { data: votacion, isPending, error, refetch } = useVotacion(id)
  const votos = useVotacionVotos(id)
  const [q, setQ] = useState('')
  const [valor, setValor] = useState<ValorVoto | null>(null)
  const [bloqueId, setBloqueId] = useState<string | null>(null)
  const [soloDisidentes, setSoloDisidentes] = useState(false)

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
        {votacion ? <GrupoVotaciones votaciones={votacion.grupoVotaciones ?? []} actual={votacion.id} hrefDe={(v) => `/votaciones/${v.id}`} /> : null}
      </PageHeader>

      <VotacionTotales votacion={votacion} />

      {id !== null ? <VotacionRecinto key={id} votacionId={id} votacion={votacion} /> : null}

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
