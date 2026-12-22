import { useMemo } from 'react'
import { useBuildInfo, useCobertura, useGobiernos } from '@/shared/api/catalog'
import type { CoberturaAnual } from '@/shared/api/contracts'
import { StackedBars } from '@/shared/charts'
import { METRICAS } from '@/shared/domain/metricas'
import { fmtDecimal, fmtInt } from '@/shared/lib/format'
import { inlineText, parseMarkdown } from '@/shared/lib/markdown'
import { useHashScroll } from '@/shared/lib/sectionNav'
import { Card, DataTable, ErrorState, Markdown, PageHeader, SkeletonText, type Column } from '@/shared/ui'
import { CoberturaDatos } from '../components/CoberturaDatos'
import { CreditosLogos } from '../components/CreditosLogos'
import { ReglasDinamica } from '../components/ReglasDinamica'

const pct = (value: number | null) => (value == null ? '—' : `${fmtDecimal(value, 1)} %`)

export function MetodologiaPage() {
  // Otras páginas enlazan a una sección (`/metodologia#dinamica`).
  useHashScroll()
  const { data, isPending, error, refetch } = useCobertura()
  const build = useBuildInfo()
  const gobiernos = useGobiernos()
  const anios = useMemo(() => [...(data?.anios ?? [])].sort((a, b) => b.anio - a.anio), [data])
  const indice = useMemo(() => parseMarkdown(data?.caveats).flatMap((block) => (block.type === 'heading' && block.level === 2 ? [{ id: block.id, text: inlineText(block.children) }] : [])), [data])

  const identidad = useMemo(
    () =>
      [...anios]
        .reverse()
        .filter((a) => a.votos > 0)
        .map((a) => ({
          id: a.anio,
          label: String(a.anio),
          segments: [
            { key: 'oficial', label: 'Identidad del padrón oficial', value: a.pctIdentidadOficial ?? 0, color: 'var(--vote-afirmativo)' },
            { key: 'derivada', label: 'Identidad derivada de las actas', value: a.pctIdentidadDerivada ?? 0, color: 'var(--vote-abstencion)' },
            { key: 'sin', label: 'Sin identificar', value: a.pctSinIdentidad ?? 0, color: 'var(--vote-negativo)' },
          ],
        })),
    [anios],
  )

  const columns = useMemo<Column<CoberturaAnual>[]>(
    () => [
      { id: 'anio', header: 'Año', numeric: true, cell: (a) => <span className="font-semibold">{a.anio}</span> },
      { id: 'reuniones', header: 'Sesiones', numeric: true, cell: (a) => fmtInt(a.reuniones) },
      { id: 'votaciones', header: 'Votaciones', numeric: true, cell: (a) => fmtInt(a.votaciones) },
      { id: 'votos', header: 'Votos', numeric: true, cell: (a) => fmtInt(a.votos), responsive: 'hidden sm:table-cell' },
      { id: 'personas', header: 'Personas', numeric: true, cell: (a) => fmtInt(a.personas), responsive: 'hidden sm:table-cell' },
      { id: 'bloques', header: 'Bloques', numeric: true, cell: (a) => fmtInt(a.bloques), responsive: 'hidden md:table-cell' },
      { id: 'diarios', header: 'Diarios', title: 'Diarios de Sesiones procesados', numeric: true, cell: (a) => (a.diarios > 0 ? fmtInt(a.diarios) : '—') },
      { id: 'intervenciones', header: 'Intervenciones', numeric: true, cell: (a) => (a.intervenciones > 0 ? fmtInt(a.intervenciones) : '—'), responsive: 'hidden md:table-cell' },
      { id: 'proyectos', header: 'Proyectos', numeric: true, cell: (a) => (a.proyectos > 0 ? fmtInt(a.proyectos) : '—'), responsive: 'hidden lg:table-cell' },
      { id: 'oficial', header: 'Identidad oficial', title: 'Votos atribuidos a una persona del padrón oficial', numeric: true, cell: (a) => pct(a.pctIdentidadOficial) },
      { id: 'derivada', header: 'Derivada', title: 'Votos atribuidos a una identidad reconstruida desde las actas', numeric: true, cell: (a) => pct(a.pctIdentidadDerivada), responsive: 'hidden sm:table-cell' },
      { id: 'sin', header: 'Sin identificar', numeric: true, cell: (a) => pct(a.pctSinIdentidad), responsive: 'hidden sm:table-cell' },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Metodología"
        lede="De dónde salen los datos, qué cubren, cómo se calcula cada indicador y cuáles son sus límites. Si un número te llama la atención, la explicación debería estar acá."
      />

      <CoberturaDatos cobertura={data} build={build.data} loading={isPending} />

      <Card as="section" title="Indicadores" description="Las mismas definiciones que acompañan a cada columna y gráfico del sitio.">
        <dl className="grid gap-x-8 gap-y-4 md:grid-cols-2">
          {Object.entries(METRICAS).map(([key, m]) => (
            <div key={key}>
              <dt className="font-semibold text-ink">{m.label}</dt>
              <dd className="mt-0.5 text-sm text-ink-muted">{m.help}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <ReglasDinamica gobiernos={gobiernos.data} loading={gobiernos.isPending} />

      <section id="cobertura" className="flex scroll-mt-28 flex-col gap-6">
        <h2 className="font-serif text-2xl font-semibold text-ink">Cobertura por año</h2>
        <Card as="section" title="¿A quién se le atribuye cada voto?" description="Porcentaje de los votos de cada año según el origen de la identidad del votante. Antes de 2010 el padrón oficial es incompleto.">
          <StackedBars rows={identidad} mode="share" loading={isPending} error={error} onRetry={() => void refetch()} valueFormat={(v) => `${fmtDecimal(v, 1)} %`} ariaLabel="Origen de la identidad de los votos por año" />
        </Card>
        <Card as="section" padding="flush" title="Qué hay de cada año">
          <DataTable caption="Cobertura de datos por año" columns={columns} rows={data ? anios : undefined} rowKey={(a) => a.anio} loading={isPending} error={error} onRetry={() => void refetch()} dense maxHeight="32rem" />
        </Card>
      </section>

      <section id="limitaciones" className="flex scroll-mt-28 flex-col gap-4">
        {error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : isPending ? (
          <Card>
            <SkeletonText lines={10} />
          </Card>
        ) : data.caveats ? (
          <div className="grid gap-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
            {indice.length > 1 ? (
              <nav aria-label="Contenido de las limitaciones" className="hidden self-start lg:sticky lg:top-28 lg:block">
                <p className="mb-2 text-2xs font-semibold tracking-wider text-ink-subtle uppercase">En esta sección</p>
                <ul className="flex flex-col gap-1.5 border-l border-line text-sm">
                  {indice.map((item) => (
                    <li key={item.id}>
                      <a href={`#${item.id}`} className="-ml-px block border-l border-transparent pl-3 text-ink-muted hover:border-accent hover:text-ink">
                        {item.text}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}
            <Card as="article" className="min-w-0">
              {/* El texto lo genera el pipeline de datos en cada corrida: acá solo se muestra. */}
              <Markdown source={data.caveats} headingOffset={1} />
            </Card>
          </div>
        ) : (
          <Card>
            <p className="text-sm text-ink-muted">Esta versión de la base no incluye el texto de limitaciones.</p>
          </Card>
        )}
      </section>

      <CreditosLogos />
    </div>
  )
}
