import { StackedShareBar, SwatchLabel } from '@/shared/charts'
import { APOYO, MIN_VOTACIONES_APOYO, PARTES_APOYO, proporcionApoyo, segmentosApoyo } from '@/shared/domain/dinamica'
import { cn } from '@/shared/lib/cn'
import { fmtInt, fmtPct, plural } from '@/shared/lib/format'
import { MetaLine, MetricLabel, Stat } from '@/shared/ui'
import type { ApoyoGobierno } from '../apoyo'
import { ApoyoPorAnio } from './ApoyoPorAnio'

/** Un bloque frente a un gobierno: primero el total de todo ese gobierno; después, si hubo más de un año, cada uno. */
export function ApoyoDetalle({ apoyo, anio }: { apoyo: ApoyoGobierno; anio: number }) {
  const { gobierno, total, anios } = apoyo
  const [hasta, desde] = [anios[0]?.anio, anios.at(-1)?.anio]
  const conPorcentaje = proporcionApoyo(total, 'con') !== null
  return (
    <section aria-label={`Apoyo al gobierno de ${gobierno.presidencia}`} className="@container">
      <div className={cn('grid items-start gap-x-10 gap-y-4', anios.length > 1 && '@4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]')}>
        <div className="flex min-w-0 flex-col gap-2">
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 @lg:grid-cols-[repeat(4,auto)]">
            {PARTES_APOYO.map((parte) => (
              <Stat
                key={parte}
                size="sm"
                label={<SwatchLabel color={APOYO[parte].color}>{APOYO[parte].label}</SwatchLabel>}
                value={conPorcentaje ? fmtPct(proporcionApoyo(total, parte), 1) : fmtInt(total[parte])}
              />
            ))}
          </div>
          {/* Mismo alto con barra o con texto: cambiar de alcance no mueve lo de abajo. */}
          <div className="flex min-h-5 items-center">
            {conPorcentaje ? (
              <StackedShareBar showLegend={false} className="flex-1" ariaLabel="Reparto de todas sus votaciones, sumadas" segments={segmentosApoyo(total)} />
            ) : (
              <p className="text-xs text-ink-muted">Suma de menos de {MIN_VOTACIONES_APOYO} votaciones: sin porcentajes.</p>
            )}
          </div>
          <MetaLine
            label="Datos de la comparación"
            items={[
              // El rango de años deja claro que el total no es el del año elegido.
              <span key="gobierno" className="num">
                {gobierno.presidencia}, {desde === hasta ? hasta : `${desde}–${hasta}`}
              </span>,
              <span key="votaciones" className="num">{plural(total.votaciones, 'votación', 'votaciones')}</span>,
              total.evaluables > 0 ? (
                <MetricLabel key="decisivo" metrica="decisivo">
                  decisivo en {fmtInt(total.decisivas)} de {fmtInt(total.evaluables)}
                </MetricLabel>
              ) : null,
            ]}
          />
        </div>
        {anios.length > 1 ? <ApoyoPorAnio anios={anios} anio={anio} /> : null}
      </div>
    </section>
  )
}
