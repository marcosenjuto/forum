import type { BuildInfo, Cobertura } from '@/shared/api/contracts'
import { fmtDate, fmtInt } from '@/shared/lib/format'
import { Card, Stat } from '@/shared/ui'

export interface CoberturaDatosProps {
  cobertura: Cobertura | undefined
  build: BuildInfo | undefined
  loading?: boolean
}

function rango(anios: number[]): string | null {
  return anios.length > 0 ? `${Math.min(...anios)}–${Math.max(...anios)}` : null
}

/**
 * Resumen de la cobertura de datos: qué años cubre el observatorio, cuánto hay de cada cosa,
 * hasta qué fecha llegan los datos y qué versión de la base se está viendo.
 */
export function CoberturaDatos({ cobertura, build, loading = false }: CoberturaDatosProps) {
  const filas = cobertura?.anios ?? []
  const votaciones = rango(filas.filter((a) => a.votaciones > 0).map((a) => a.anio))
  const diarios = rango(filas.filter((a) => a.diarios > 0).map((a) => a.anio))
  const tablas = build?.tablas ?? cobertura?.totales

  return (
    <Card as="section" title="Cobertura de datos" description="Qué abarca esta versión de la base y hasta cuándo llega.">
      <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label="Votaciones nominales" value={votaciones ?? 's/d'} hint={`${fmtInt(tablas?.votaciones)} votaciones`} loading={loading} />
        <Stat label="Votos individuales" value={fmtInt(tablas?.votos)} hint={`${fmtInt(tablas?.personas)} personas`} loading={loading} />
        <Stat label="Diarios de sesiones" value={diarios ?? 's/d'} hint={`${fmtInt(tablas?.intervenciones)} intervenciones`} loading={loading} />
        <Stat label="Datos hasta" value={fmtDate(cobertura?.dataHasta)} hint="Última votación o sesión cargada" loading={loading} />
        <Stat
          label="Versión de la base"
          value={<span title={cobertura?.buildId}>{cobertura?.buildId.slice(0, 8) ?? '—'}</span>}
          hint={build ? `Esquema ${build.schemaVersion}` : undefined}
          loading={loading}
          className="lg:col-span-2"
        />
      </div>
      <p className="mt-5 text-sm text-ink-muted">
        El padrón oficial de diputados solo es completo desde diciembre de 2009: antes de esa fecha, la identidad de muchos votantes se reconstruye desde las actas.
        El detalle año por año está en{' '}
        <a href="#cobertura" className="rounded-sm text-accent underline">
          Cobertura por año
        </a>
        .
      </p>
    </Card>
  )
}
