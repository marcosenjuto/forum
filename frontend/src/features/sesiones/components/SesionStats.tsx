import type { ReunionDetalle } from '@/shared/api/contracts'
import { fmtDuration, fmtInt } from '@/shared/lib/format'
import { Card, Stat } from '@/shared/ui'

/** Cifras de la sesión: votaciones, presentes, quórum, duración, intervenciones y ausencias según el diario. */
export function SesionStats({ reunion }: { reunion: ReunionDetalle }) {
  const stats = reunion.stats
  const conDiario = reunion.diario != null
  const nominales = stats?.votacionesNominales ?? 0
  return (
    <Card as="section">
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 xl:grid-cols-6">
        <Stat size="sm" label="Votaciones" value={fmtInt(reunion.votaciones)} hint={stats ? `${fmtInt(nominales)} nominales` : undefined} />
        <Stat size="sm" label="Presentes (mediana)" value={fmtInt(stats?.presentesMediana)} hint={stats?.presentesMin != null ? `entre ${fmtInt(stats.presentesMin)} y ${fmtInt(stats.presentesMax)}` : 'sin votaciones nominales'} />
        <Stat
          size="sm"
          label="Quórum"
          value={!stats || nominales === 0 ? '—' : stats.sinQuorum ? 'Se perdió' : 'Siempre'}
          hint={
            !stats || nominales === 0
              ? undefined
              : stats.sinQuorum
                ? `${fmtInt(stats.votacionesSinQuorum)} ${stats.votacionesSinQuorum === 1 ? 'votación registrada' : 'votaciones registradas'} sin quórum`
                : 'ningún acta registra falta de quórum'
          }
        />
        <Stat size="sm" label="Duración de las votaciones" value={fmtDuration(stats?.duracionMin)} hint="de la primera a la última" />
        <Stat size="sm" label="Intervenciones" value={conDiario ? fmtInt(reunion.intervenciones) : '—'} hint={conDiario ? `${fmtInt(reunion.diario?.paginas)} páginas de diario` : 'diario no procesado'} />
        <Stat
          size="sm"
          label="Ausentes y licencias"
          value={conDiario ? fmtInt(reunion.asistenciaDiario.filter((a) => a.estado !== 'PRESENTE').reduce((s, a) => s + a.personas, 0)) : '—'}
          hint="según el diario"
        />
      </div>
    </Card>
  )
}
