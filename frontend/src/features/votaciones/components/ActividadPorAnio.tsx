import { useMemo } from 'react'
import { useCobertura } from '@/shared/api/catalog'
import { TimeSeries } from '@/shared/charts'
import { fmtInt } from '@/shared/lib/format'
import { Card } from '@/shared/ui'

const at = (anio: number) => new Date(Date.UTC(anio, 6, 1))
const yearLabel = (x: number | Date) => String(new Date(x).getUTCFullYear())

/** Votaciones nominales e intervenciones por año. */
export function ActividadPorAnio() {
  const cobertura = useCobertura()
  const anios = useMemo(() => (cobertura.data?.anios ?? []).filter((a) => a.votaciones > 0).sort((a, b) => a.anio - b.anio), [cobertura.data])
  const votaciones = useMemo(
    () => [{ id: 'votaciones', label: 'Votaciones nominales', color: 'var(--accent)', points: anios.map((a) => ({ x: at(a.anio), y: a.votacionesNominales })) }],
    [anios],
  )
  const discursos = useMemo(
    () => [{ id: 'intervenciones', label: 'Intervenciones en el recinto', color: 'var(--vote-abstencion)', points: anios.filter((a) => a.diarios > 0).map((a) => ({ x: at(a.anio), y: a.intervenciones })) }],
    [anios],
  )
  return (
    <div className="flex flex-col gap-6">
      <Card as="section" title="Votaciones nominales por año">
        <TimeSeries
          series={votaciones}
          variant="area"
          height={170}
          loading={cobertura.isPending}
          error={cobertura.error}
          onRetry={() => void cobertura.refetch()}
          yFormat={(v) => fmtInt(v)}
          xFormat={yearLabel}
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
          xFormat={yearLabel}
          showLegend={false}
          ariaLabel="Cantidad de intervenciones por año"
        />
      </Card>
    </div>
  )
}
