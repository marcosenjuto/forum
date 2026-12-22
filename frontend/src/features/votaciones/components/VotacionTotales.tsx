import type { VotacionDetalle } from '@/shared/api/contracts'
import { StackedShareBar } from '@/shared/charts'
import { BANCAS, conteoSegments, QUORUM, VOTO_META, type Voto } from '@/shared/domain/votes'
import { fmtInt } from '@/shared/lib/format'
import { Card, Skeleton, Stat } from '@/shared/ui'
import { BloquesDecisivos } from './BloquesDecisivos'

/** Los cuatro conteos del acta, en el orden de la barra. El color de cada cifra es el de su segmento: no hace falta leyenda. */
const CONTEOS: ReadonlyArray<{ voto: Voto; label: string; campo: 'afirmativos' | 'negativos' | 'abstenciones' | 'ausentes' }> = [
  { voto: 'AFIRMATIVO', label: 'A favor', campo: 'afirmativos' },
  { voto: 'NEGATIVO', label: 'En contra', campo: 'negativos' },
  { voto: 'ABSTENCION', label: 'Abstenciones', campo: 'abstenciones' },
  { voto: 'AUSENTE', label: 'Ausentes', campo: 'ausentes' },
]

/** Totales oficiales del acta: cifras coloreadas como la barra de reparto, más presentes (quórum), margen y qué votos cambiaban el resultado. */
export function VotacionTotales({ votacion }: { votacion: VotacionDetalle | undefined }) {
  return (
    <Card as="section" padding="flush">
      {/* Consultas de contenedor: la misma franja va a todo el ancho (ficha) o en la columna del explorador de la sesión. */}
      <div className="@container px-4 py-3 sm:px-5">
        {!votacion ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <div className="flex flex-col gap-2.5">
            <div className="grid grid-cols-2 gap-x-6 gap-y-3 @md:grid-cols-3 @4xl:grid-cols-6">
              {CONTEOS.map(({ voto, label, campo }) => (
                <Stat
                  key={voto}
                  size="sm"
                  label={
                    <span className="inline-flex items-center gap-1.5">
                      <span aria-hidden className="size-2.5 shrink-0 rounded-xs" style={{ backgroundColor: VOTO_META[voto].color }} />
                      {label}
                    </span>
                  }
                  value={<span className={VOTO_META[voto].inkClass}>{fmtInt(votacion[campo])}</span>}
                />
              ))}
              <Stat size="sm" label="Presentes" value={fmtInt(votacion.presentes)} hint={votacion.presentes != null ? `quórum: ${QUORUM} de ${BANCAS}` : 'el acta no lo informa'} />
              <Stat size="sm" label="Margen" value={votacion.margen != null ? fmtInt(votacion.margen) : '—'} hint="afirmativos − negativos" />
            </div>
            {votacion.afirmativos != null ? (
              <StackedShareBar size="md" showLegend={false} ariaLabel="Reparto de los votos" segments={conteoSegments(votacion)} />
            ) : (
              <p className="text-sm text-ink-muted">El acta de esta votación no publica los totales.</p>
            )}
            <BloquesDecisivos votacion={votacion} />
          </div>
        )}
      </div>
    </Card>
  )
}
