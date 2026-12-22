import { useMemo } from 'react'
import { useAnios, useBlocColor } from '@/shared/api/catalog'
import type { BloqueDetalle, BloqueMiembro, RankingFila } from '@/shared/api/contracts'
import { useApiPage } from '@/shared/api/hooks'
import { RankedBars, TimeSeries } from '@/shared/charts'
import { logoDeBloque } from '@/shared/domain/logosBloques'
import { codecs, useUrlParam } from '@/shared/filters'
import { isApiError } from '@/shared/lib/api'
import { fmtDate, fmtInt, fmtPct } from '@/shared/lib/format'
import { blocName, blocShort, personName } from '@/shared/lib/names'
import { useIdParam } from '@/shared/lib/params'
import { BlocLogo, Card, DataTable, ErrorState, InfoTip, MetricLabel, NotFoundState, PageHeader, PersonaCell, Select, Skeleton, type Column } from '@/shared/ui'
import { useBloque, useSimilitudBloques } from '../api/queries'
import { ApoyoAlGobierno } from '../components/ApoyoAlGobierno'
import { BloqueIndicadores } from '../components/BloqueIndicadores'
import { BloqueMeta } from '../components/BloqueMeta'
import { VotacionesBloque } from '../components/VotacionesBloque'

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

  if (id === null || (isApiError(error) && error.isNotFound)) return <NotFoundState title="No encontramos ese bloque" description="Puede que el enlace esté incompleto." />
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />

  const nombre = bloque ? blocName(bloque.nombre) : ''
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        compact
        crumb={nombre}
        title={isPending ? <Skeleton className="h-8 w-80 max-w-full" /> : nombre}
        media={<BlocLogo bloque={bloque} logo={logoDeBloque(id)} size="lg" />}
        meta={bloque ? <BloqueMeta bloque={bloque} /> : <Skeleton className="h-5 w-96 max-w-full" />}
        actions={<Select label="Año" hideLabel className="w-28" value={anio ?? null} onChange={(value) => setAnio(value ?? 0)} options={anios.map((a) => ({ value: a, label: String(a) }))} />}
      />

      <BloqueIndicadores stats={fila} loading={isPending} />

      <ApoyoAlGobierno key={id} bloqueId={id} anio={anio} loading={isPending} />

      <div className="grid gap-4 xl:grid-cols-2">
        <Card as="section" title="Cohesión, presentismo y éxito por año">
          <TimeSeries series={serie} loading={isPending} yDomain={[0, 1]} yFormat={(v) => fmtPct(v)} xFormat={(x) => String(new Date(x).getUTCFullYear())} ariaLabel="Cohesión, presentismo y tasa de éxito por año" />
        </Card>
        <Card
          as="section"
          title={
            <span className="inline-flex items-center gap-1">
              Tamaño del bloque
              <InfoTip label="Cómo se cuenta el tamaño del bloque">Personas distintas que votaron por el bloque cada año y el máximo que lo integró a la vez (un bloque con recambios suma más personas que bancas).</InfoTip>
            </span>
          }
        >
          <TimeSeries series={serieMiembros} loading={isPending} yFormat={(v) => fmtInt(v)} xFormat={(x) => String(new Date(x).getUTCFullYear())} ariaLabel="Miembros del bloque por año" />
        </Card>
      </div>

      <VotacionesBloque bloqueId={id} anio={anio} />

      <div className="grid gap-4 xl:grid-cols-2">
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
