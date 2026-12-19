import { ArrowRight } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useHemiciclo, useVotaciones } from '@/features/votaciones/api/queries'
import { VotacionTitulo } from '@/features/votaciones/components/VotacionRow'
import { useBlocColor, useBuildInfo, useCobertura } from '@/shared/api/catalog'
import { Hemiciclo, TimeSeries, type HemicicloSeat } from '@/shared/charts'
import { fmtDate, fmtInt } from '@/shared/lib/format'
import { blocName, blocShort, personName } from '@/shared/lib/names'
import { BlocChip, buttonClass, Card, EmptyState, ErrorState, PageHeader, Skeleton, Stat } from '@/shared/ui'

const ACCESOS = [
  { to: '/analisis/similitud', titulo: 'Quién vota con quién', texto: 'Matriz de coincidencia entre bloques y entre diputados, año por año.' },
  { to: '/analisis/mapa', titulo: 'Mapa político', texto: 'Cada diputado ubicado según cómo votó. Reproducí los años para ver cómo se reordena el recinto.' },
  { to: '/analisis/rankings', titulo: 'Rankings', texto: 'Presentismo, asistencia oficial, lealtad al bloque, rebeldías, intervenciones y palabras.' },
  { to: '/analisis/quorum', titulo: 'Quórum', texto: 'Cuánta gente hubo en el recinto en cada sesión y cuándo no alcanzó.' },
  { to: '/analisis/comparar', titulo: 'Comparar diputados', texto: 'Elegí de 2 a 5 y mirá en qué votaciones votaron distinto.' },
  { to: '/intervenciones', titulo: 'Buscar en los discursos', texto: 'Texto completo de los Diarios de Sesiones, con la frase resaltada.' },
] as const

export function HomePage() {
  const colorOf = useBlocColor()
  const cobertura = useCobertura()
  const build = useBuildInfo()
  const fecha = cobertura.data?.dataHasta ?? undefined
  const hemiciclo = useHemiciclo({ fecha }, fecha !== undefined)
  const ultimas = useVotaciones({ limit: 6, sort: 'fecha', order: 'desc' })

  const tablas = build.data?.tablas
  const anios = useMemo(() => (cobertura.data?.anios ?? []).filter((a) => a.votaciones > 0).sort((a, b) => a.anio - b.anio), [cobertura.data])
  const rango = anios.length > 0 ? `${anios[0]?.anio}–${anios.at(-1)?.anio}` : '…'

  const seats = useMemo<HemicicloSeat[]>(
    () =>
      (hemiciclo.data?.bancas ?? []).map((b) => ({
        id: b.persona.id,
        label: personName(b.persona.nombreCompleto),
        sublabel: [blocName(b.bloque?.nombre) || 'Sin bloque', b.distrito?.nombre].filter(Boolean).join(' · '),
        color: colorOf(b.bloque),
        group: b.bloque?.id ?? 'sin-bloque',
        groupLabel: blocShort(b.bloque?.nombre) || 'Sin bloque',
      })),
    [hemiciclo.data, colorOf],
  )

  const actividad = useMemo(() => {
    const at = (anio: number) => new Date(Date.UTC(anio, 6, 1))
    return [{ id: 'votaciones', label: 'Votaciones nominales', color: 'var(--accent)', points: anios.map((a) => ({ x: at(a.anio), y: a.votacionesNominales })) }]
  }, [anios])
  const discursos = useMemo(() => {
    const at = (anio: number) => new Date(Date.UTC(anio, 6, 1))
    return [{ id: 'intervenciones', label: 'Intervenciones en el recinto', color: 'var(--vote-abstencion)', points: anios.filter((a) => a.diarios > 0).map((a) => ({ x: at(a.anio), y: a.intervenciones })) }]
  }, [anios])

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Observatorio de la Cámara de Diputados de la Nación"
        title="Cómo vota y qué dice cada diputado"
        lede={`Todas las votaciones nominales del recinto (${rango}) y los discursos de los Diarios de Sesiones, a partir de los datos públicos de la Cámara. Sin opinión: los datos, sus fuentes y sus límites.`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/diputados" className={buttonClass({ variant: 'primary' })}>
              Ver diputados
            </Link>
            <Link to="/votaciones" className={buttonClass({ variant: 'secondary' })}>
              Ver votaciones
            </Link>
          </div>
        }
      />

      <Card as="section">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-3 xl:grid-cols-6">
          <Stat size="lg" label="Votaciones" value={fmtInt(tablas?.votaciones)} hint={rango} loading={build.isPending} />
          <Stat size="lg" label="Votos individuales" value={fmtInt(tablas?.votos)} hint="uno por diputado y votación" loading={build.isPending} />
          <Stat size="lg" label="Personas" value={fmtInt(tablas?.personas)} hint="diputados con al menos un voto" loading={build.isPending} />
          <Stat size="lg" label="Sesiones" value={fmtInt(tablas?.reuniones)} hint="reuniones del recinto" loading={build.isPending} />
          <Stat size="lg" label="Intervenciones" value={fmtInt(tablas?.intervenciones)} hint="turnos de palabra" loading={build.isPending} />
          <Stat size="lg" label="Proyectos" value={fmtInt(tablas?.proyectos)} hint="expedientes" loading={build.isPending} />
        </div>
        {build.error ? <ErrorState compact error={build.error} onRetry={() => void build.refetch()} className="mt-4" /> : null}
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
        <Card as="section" title="La Cámara hoy" description={fecha ? `Composición por bloque según el padrón oficial al ${fmtDate(fecha)}.` : undefined}>
          <Hemiciclo
            seats={seats}
            total={hemiciclo.data?.total}
            loading={hemiciclo.isPending}
            error={hemiciclo.error}
            onRetry={() => void hemiciclo.refetch()}
            showLegend={false}
            ariaLabel="Composición actual de la Cámara por bloque"
            center={
              hemiciclo.data ? (
                <span className="flex flex-col items-center">
                  <span className="num font-serif text-3xl font-semibold text-ink">{fmtInt(hemiciclo.data.total)}</span>
                  <span className="text-xs text-ink-muted">bancas</span>
                </span>
              ) : undefined
            }
          />
        </Card>
        <Card as="section" title="Bloques" description="De mayor a menor cantidad de bancas.">
          {hemiciclo.isPending ? (
            <Skeleton className="h-64 w-full" />
          ) : hemiciclo.error ? (
            <ErrorState compact error={hemiciclo.error} />
          ) : (
            <ul className="flex max-h-[26rem] flex-col gap-2 overflow-y-auto pr-1 text-sm">
              {(hemiciclo.data?.bloques ?? []).map((b) => (
                <li key={b.bloque?.id ?? 'sin'} className="flex items-center justify-between gap-3">
                  <BlocChip bloque={b.bloque} />
                  <span className="num shrink-0 font-semibold text-ink">{fmtInt(b.bancas)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card
          as="section"
          padding="flush"
          title="Últimas votaciones"
          actions={
            <Link to="/votaciones" className="inline-flex items-center gap-1 rounded-sm text-sm font-medium text-accent hover:underline">
              Todas <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          }
        >
          {ultimas.error ? (
            <ErrorState error={ultimas.error} onRetry={() => void ultimas.refetch()} />
          ) : ultimas.isPending ? (
            <div className="flex flex-col gap-4 p-5">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : ultimas.data.data.length === 0 ? (
            <EmptyState compact title="Sin votaciones" />
          ) : (
            <ul className="divide-y divide-line">
              {ultimas.data.data.map((v) => (
                <li key={v.id} className="px-4 py-3 sm:px-5">
                  <VotacionTitulo votacion={v} showDate />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="flex flex-col gap-6">
          <Card as="section" title="Votaciones nominales por año">
            <TimeSeries
              series={actividad}
              variant="area"
              height={170}
              loading={cobertura.isPending}
              error={cobertura.error}
              onRetry={() => void cobertura.refetch()}
              yFormat={(v) => fmtInt(v)}
              xFormat={(x) => String(new Date(x).getUTCFullYear())}
              showLegend={false}
              ariaLabel="Cantidad de votaciones nominales por año"
            />
          </Card>
          <Card as="section" title="Intervenciones por año" description="Solo los años con Diarios de Sesiones procesados.">
            <TimeSeries
              series={discursos}
              variant="area"
              height={170}
              loading={cobertura.isPending}
              error={cobertura.error}
              yFormat={(v) => fmtInt(v)}
              xFormat={(x) => String(new Date(x).getUTCFullYear())}
              showLegend={false}
              ariaLabel="Cantidad de intervenciones por año"
            />
          </Card>
        </div>
      </div>

      <section aria-labelledby="accesos" className="flex flex-col gap-4">
        <h2 id="accesos" className="font-serif text-2xl font-semibold text-ink">
          Explorar
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {ACCESOS.map((acceso) => (
            <li key={acceso.to}>
              <Link to={acceso.to} className="group flex h-full flex-col gap-1.5 rounded-lg border border-line bg-surface p-4 transition-colors hover:border-line-strong">
                <span className="flex items-center justify-between gap-2 font-semibold text-ink">
                  {acceso.titulo}
                  <ArrowRight className="size-4 text-ink-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
                <span className="text-sm text-ink-muted">{acceso.texto}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
