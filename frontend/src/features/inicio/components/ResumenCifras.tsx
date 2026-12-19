import { useBuildInfo } from '@/shared/api/catalog'
import { fmtInt } from '@/shared/lib/format'
import { Card, ErrorState, Stat } from '@/shared/ui'

/** Las cifras totales de la base: votaciones, votos, personas, sesiones, intervenciones y proyectos. */
export function ResumenCifras({ rango }: { rango: string }) {
  const build = useBuildInfo()
  const tablas = build.data?.tablas
  return (
    <Card as="section">
      <h2 className="sr-only">La base en cifras</h2>
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Votaciones" value={fmtInt(tablas?.votaciones)} hint={rango} loading={build.isPending} />
        <Stat label="Votos individuales" value={fmtInt(tablas?.votos)} hint="uno por diputado y votación" loading={build.isPending} />
        <Stat label="Personas" value={fmtInt(tablas?.personas)} hint="diputados con al menos un voto" loading={build.isPending} />
        <Stat label="Sesiones" value={fmtInt(tablas?.reuniones)} hint="reuniones del recinto" loading={build.isPending} />
        <Stat label="Intervenciones" value={fmtInt(tablas?.intervenciones)} hint="turnos de palabra" loading={build.isPending} />
        <Stat label="Proyectos" value={fmtInt(tablas?.proyectos)} hint="expedientes" loading={build.isPending} />
      </div>
      {build.error ? <ErrorState compact error={build.error} onRetry={() => void build.refetch()} className="mt-4" /> : null}
    </Card>
  )
}
