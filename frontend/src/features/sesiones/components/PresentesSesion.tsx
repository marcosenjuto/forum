import { useMemo } from 'react'
import type { VotacionResumen } from '@/shared/api/contracts'
import { TimeSeries } from '@/shared/charts'
import { QUORUM } from '@/shared/domain/votes'
import { fmtInt, fmtTime, isoToDate } from '@/shared/lib/format'
import { Card, EmptyState } from '@/shared/ui'

/** Presentes en cada votación nominal de la sesión, contra la línea del quórum. Sale de la lista de votaciones: sin otra consulta. */
export function PresentesSesion({ votaciones }: { votaciones: readonly VotacionResumen[] }) {
  const nominales = useMemo(() => votaciones.filter((v) => v.presentes != null), [votaciones])
  const serie = useMemo(
    () => [{ id: 'presentes', label: 'Presentes en cada votación', color: 'var(--accent)', points: nominales.map((v) => ({ x: isoToDate(v.fechaHora), y: v.presentes })) }],
    [nominales],
  )
  if (nominales.length < 2) return <EmptyState compact title="Sin serie de presentes" description="Hacen falta al menos dos votaciones nominales para ver cómo cambió la presencia." />
  return (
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
  )
}
