import type { BloqueDetalle } from '@/shared/api/contracts'
import { fmtInt, fmtPct } from '@/shared/lib/format'
import { Card, MetricLabel, Stat } from '@/shared/ui'

export interface BloqueIndicadoresProps {
  /** Indicadores del año elegido; sin definir si el bloque no votó ese año. */
  stats: BloqueDetalle['stats'][number] | undefined
  loading?: boolean
}

/** Las cifras del bloque en el año elegido. Sin título: el año está en el selector del encabezado. */
export function BloqueIndicadores({ stats, loading = false }: BloqueIndicadoresProps) {
  return (
    <Card as="section">
      {!loading && !stats ? (
        <p className="text-sm text-ink-muted">El bloque no tiene votaciones registradas ese año.</p>
      ) : (
        <div className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-3 xl:grid-cols-6">
          <Stat
            loading={loading}
            label="Miembros en el año"
            value={fmtInt(stats?.miembros)}
            hint={stats?.miembrosMaxSimultaneos != null ? `máximo simultáneo: ${fmtInt(stats.miembrosMaxSimultaneos)}` : 'personas distintas'}
          />
          <Stat loading={loading} label={<MetricLabel metrica="rice" short />} value={fmtPct(stats?.cohesionRiceMedia, 1)} hint="en divididas, según votos" />
          <Stat loading={loading} label="Votaciones divididas" value={fmtInt(stats?.votacionesDivididas)} hint={`de ${fmtInt(stats?.votaciones)} votaciones`} />
          <Stat loading={loading} label={<MetricLabel metrica="presentismo" short />} value={fmtPct(stats?.presentismo, 1)} hint="en las votaciones" />
          <Stat loading={loading} label={<MetricLabel metrica="exito" />} value={fmtPct(stats?.tasaExito, 1)} hint="votó con el resultado" />
          <Stat loading={loading} label="Votaciones" value={fmtInt(stats?.votaciones)} hint="en las que participó" />
        </div>
      )}
    </Card>
  )
}
