import { useState, type ReactNode } from 'react'
import { Heatmap, Hemiciclo, RankedBars, Scatter, Sparkline, StackedBars, StackedShareBar, TimelineStrip, TimeSeries, type HemicicloSeat } from '@/shared/charts'
import { conteoSegments, VALORES_VOTO } from '@/shared/domain/votes'
import { fmtPct } from '@/shared/lib/format'
import { blocColor } from '@/shared/lib/palette'
import {
  Avatar,
  Badge,
  BlocChip,
  Button,
  Card,
  DataTable,
  DateRange,
  EmptyState,
  ErrorState,
  InfoTip,
  Markdown,
  MetricLabel,
  MultiSelect,
  PageHeader,
  Pagination,
  PersonaCell,
  QuorumBadge,
  ResultadoBadge,
  SearchInput,
  Segmented,
  Select,
  Skeleton,
  Snippet,
  Stat,
  VoteBadge,
  type DateRangeValue,
} from '@/shared/ui'

/** Datos sintéticos, solo para ver los componentes: no representan a nadie. */
const BLOQUES = [
  { id: 'union-por-la-patria', nombre: 'UNIÓN POR LA PATRIA', familia: null, n: 96 },
  { id: 'la-libertad-avanza', nombre: 'LA LIBERTAD AVANZA', familia: null, n: 88 },
  { id: 'pro', nombre: 'PRO', familia: null, n: 30 },
  { id: 'ucr-union-civica-radical', nombre: 'UCR - UNIÓN CÍVICA RADICAL', familia: null, n: 20 },
  { id: 'provincias-unidas', nombre: 'PROVINCIAS UNIDAS', familia: null, n: 14 },
  { id: 'bloque-de-prueba', nombre: 'BLOQUE DE PRUEBA', familia: null, n: 9 },
] as const

const SEATS: HemicicloSeat[] = BLOQUES.flatMap((b) =>
  Array.from({ length: b.n }, (_, i) => ({ id: `${b.id}-${i}`, label: `Banca ${i + 1}`, sublabel: b.nombre, color: blocColor(b.id, b.nombre), group: b.id, groupLabel: b.nombre })),
)
const ITEMS = BLOQUES.map((b) => ({ id: b.id, label: b.nombre, color: blocColor(b.id, b.nombre) }))
const MATRIX = BLOQUES.map((_, i) => BLOQUES.map((__, j) => (i === j ? 1 : Math.round((0.25 + ((i * 7 + j * 7) % 11) / 16) * 100) / 100)))
const YEARS = Array.from({ length: 12 }, (_, i) => 2015 + i)
const SERIE = [
  { id: 'a', label: 'Serie A', points: YEARS.map((y, i) => ({ x: new Date(Date.UTC(y, 6, 1)), y: 0.6 + 0.3 * Math.sin(i / 2) })) },
  { id: 'b', label: 'Serie B', dashed: true, points: YEARS.map((y, i) => ({ x: new Date(Date.UTC(y, 6, 1)), y: i === 4 ? null : 0.5 + 0.2 * Math.cos(i / 3) })) },
]
const POINTS = SEATS.filter((_, i) => i % 3 === 0).map((s, i) => ({ id: s.id, x: Math.cos(i * 1.7) * (0.3 + (i % 7) / 10), y: Math.sin(i * 2.3) * (0.2 + (i % 5) / 9), label: s.label, sublabel: s.sublabel, color: s.color, group: s.group }))
const CONTEO = { afirmativos: 142, negativos: 87, abstenciones: 6, ausentes: 22 }
const PERSONA = { id: 'KIT0001', nombreCompleto: 'PERSONA DE EJEMPLO, MARÍA DE LOS ÁNGELES' }
const MD = `## Título de ejemplo\n\nPárrafo con **negrita**, *cursiva*, \`código\` y un [enlace](https://example.org).\n\n- Primer ítem\n- Segundo ítem\n\n| Año | Valor |\n|---|---:|\n| 2024 | 1.234 |\n| 2025 | 5.678 |`

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-serif text-2xl font-semibold text-ink">{title}</h2>
      {children}
    </section>
  )
}

function Kit() {
  const [seg, setSeg] = useState<'a' | 'b'>('a')
  const [multi, setMulti] = useState<string[]>(['pro'])
  const [range, setRange] = useState<DateRangeValue>({})
  const [q, setQ] = useState('')
  const [page, setPage] = useState(3)
  return (
    <div className="flex flex-col gap-10 bg-canvas p-4 text-ink sm:p-6">
      <Section title="Primitivas">
        <Card title="Botones, etiquetas y votos">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary">Primario</Button>
              <Button variant="secondary">Secundario</Button>
              <Button variant="ghost">Fantasma</Button>
              <Button variant="danger">Peligro</Button>
              <Button loading>Cargando</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Neutro</Badge>
              <Badge tone="accent">Acento</Badge>
              <Badge tone="ok">Bien</Badge>
              <Badge tone="warn">Atención</Badge>
              <Badge tone="danger">Error</Badge>
              <Badge variant="outline">Contorno</Badge>
              <ResultadoBadge resultado="AFIRMATIVO" />
              <ResultadoBadge resultado="NEGATIVO" />
              <ResultadoBadge resultado="EMPATE" />
              <ResultadoBadge resultado={null} />
              <QuorumBadge quorum />
              <QuorumBadge quorum={false} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {VALORES_VOTO.map((v) => (
                <VoteBadge key={v} voto={v} />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-4">
              {BLOQUES.map((b) => (
                <BlocChip key={b.id} bloque={b} link={false} />
              ))}
              <BlocChip bloque={null} />
            </div>
            <div className="flex flex-wrap items-center gap-6">
              <PersonaCell persona={PERSONA} bloque={BLOQUES[0]} distrito={{ id: 'AR-B', nombre: 'Buenos Aires' }} link={false} />
              <PersonaCell persona={null} fallback="APELLIDO, Nombre impreso" />
              <Avatar name="Ejemplo, Persona" size="lg" />
              <MetricLabel metrica="presentismo" />
              <InfoTip label="Ayuda de ejemplo">Texto de ayuda de ejemplo.</InfoTip>
            </div>
          </div>
        </Card>
        <Card title="Controles">
          <div className="flex flex-wrap items-end gap-3">
            <SearchInput label="Buscar" value={q} onChange={setQ} className="w-56" />
            <Select label="Selección" className="w-40" value="a" onChange={() => undefined} options={[{ value: 'a', label: 'Opción A' }, { value: 'b', label: 'Opción B' }]} />
            <MultiSelect<string> label="Bloques" className="w-56" options={ITEMS.map((b) => ({ value: String(b.id), label: b.label, color: b.color }))} value={multi} onChange={setMulti} />
            <DateRange value={range} onChange={setRange} />
            <Segmented label="Segmentado" value={seg} onChange={setSeg} options={[{ value: 'a', label: 'Uno' }, { value: 'b', label: 'Dos' }]} />
          </div>
        </Card>
        <div className="grid gap-4 md:grid-cols-3">
          <Card title="Indicadores">
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Presentismo" value={fmtPct(0.873, 1)} hint="131 de 150" aside={<Sparkline values={[0.6, 0.7, 0.65, 0.8, 0.87]} ariaLabel="Tendencia" />} />
              <Stat label="Cargando" value="" loading />
            </div>
          </Card>
          <Card title="Vacío">
            <EmptyState compact title="Sin resultados" description="Probá con otros filtros." />
          </Card>
          <Card title="Error">
            <ErrorState compact error={new Error('Error de ejemplo')} onRetry={() => undefined} />
          </Card>
        </div>
        <Card padding="flush" title="Tabla" footer={<Pagination page={page} pageSize={25} total={257} onPageChange={setPage} itemsLabel="filas" />}>
          <DataTable
            caption="Tabla de ejemplo"
            rows={BLOQUES.slice(0, 4)}
            rowKey={(b) => b.id}
            columns={[
              { id: 'bloque', header: 'Bloque', cell: (b) => <BlocChip bloque={b} link={false} /> },
              { id: 'n', header: 'Bancas', numeric: true, sortable: true, cell: (b) => b.n },
              { id: 'barra', header: 'Reparto', cell: () => <StackedShareBar size="sm" ariaLabel="Reparto" segments={conteoSegments(CONTEO)} /> },
            ]}
          />
        </Card>
        <div className="grid gap-4 md:grid-cols-2">
          <Card title="Extracto con resaltado seguro">
            <p className="text-sm">
              <Snippet html={'Texto con una <mark>coincidencia</mark> y <script>alert(1)</script> que se muestra como texto.'} />
            </p>
            <Skeleton className="mt-4 h-4 w-40" />
          </Card>
          <Card title="Markdown">
            <Markdown source={MD} headingOffset={1} />
          </Card>
        </div>
      </Section>

      <Section title="Gráficos">
        <div className="grid gap-4 xl:grid-cols-2">
          <Card title="Hemiciclo">
            <Hemiciclo seats={SEATS} ariaLabel="Hemiciclo de ejemplo" />
          </Card>
          <Card title="Matriz de calor">
            <Heatmap rows={ITEMS} values={MATRIX} valueFormat={(v) => fmtPct(v)} scaleLabels={{ low: 'distinto', high: 'igual' }} ariaLabel="Matriz de ejemplo" />
          </Card>
          <Card title="Serie temporal">
            <TimeSeries series={SERIE} yDomain={[0, 1]} yFormat={(v) => fmtPct(v)} xFormat={(x) => String(new Date(x).getUTCFullYear())} referenceLines={[{ value: 0.5, label: 'Referencia' }]} ariaLabel="Serie de ejemplo" />
          </Card>
          <Card title="Dispersión">
            <Scatter points={POINTS} height={320} xLabel="Eje 1" yLabel="Eje 2" ariaLabel="Dispersión de ejemplo" />
          </Card>
          <Card title="Barras ordenadas">
            <RankedBars data={BLOQUES.map((b) => ({ id: b.id, label: b.nombre, value: b.n / 100, color: blocColor(b.id, b.nombre) }))} max={1} valueFormat={(v) => fmtPct(v)} ariaLabel="Ranking de ejemplo" />
          </Card>
          <Card title="Barras apiladas y reparto">
            <div className="flex flex-col gap-5">
              <StackedShareBar size="lg" showLegend showValues ariaLabel="Reparto de votos" segments={conteoSegments(CONTEO)} markers={[{ value: 129, label: 'Mayoría' }]} />
              <StackedBars rows={BLOQUES.slice(0, 4).map((b, i) => ({ id: b.id, label: b.nombre, segments: conteoSegments({ afirmativos: b.n - i * 5, negativos: i * 4, abstenciones: i, ausentes: 3 }) }))} ariaLabel="Votos por bloque" />
            </div>
          </Card>
          <Card title="Línea de tiempo">
            <TimelineStrip
              ariaLabel="Trayectoria de ejemplo"
              rows={[
                { id: 'm', label: 'Mandato', spans: [{ id: 1, start: '2015-12-10', end: '2019-12-09', label: 'Buenos Aires' }, { id: 2, start: '2021-12-10', end: null, label: 'Buenos Aires' }] },
                { id: 'b', label: 'Bloque', spans: [{ id: 1, start: '2015-12-10', end: '2018-03-01', label: 'PRO', color: blocColor('pro') }, { id: 2, start: '2018-03-01', end: null, label: 'UCR', color: blocColor('ucr') }] },
              ]}
            />
          </Card>
          <Card title="Estados de un gráfico">
            <div className="grid gap-4 sm:grid-cols-2">
              <TimeSeries series={[]} loading height={140} ariaLabel="Cargando" />
              <TimeSeries series={[]} height={140} ariaLabel="Vacío" />
            </div>
          </Card>
        </div>
      </Section>
    </div>
  )
}

/** Catálogo de componentes (solo desarrollo, en `/_kit`). Muestra cada primitiva y gráfico en claro y en oscuro. */
export function KitPage() {
  const [modo, setModo] = useState<'actual' | 'ambos'>('actual')
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Catálogo de componentes"
        lede="Primitivas y gráficos del sistema de diseño con datos sintéticos. Solo existe en desarrollo."
        actions={<Segmented label="Tema" value={modo} onChange={setModo} options={[{ value: 'actual', label: 'Tema actual' }, { value: 'ambos', label: 'Claro y oscuro' }]} />}
      />
      {modo === 'actual' ? (
        <Kit />
      ) : (
        <div className="grid gap-6 2xl:grid-cols-2">
          <div className="light overflow-hidden rounded-xl border border-line">
            <Kit />
          </div>
          <div className="dark overflow-hidden rounded-xl border border-line">
            <Kit />
          </div>
        </div>
      )}
    </div>
  )
}
