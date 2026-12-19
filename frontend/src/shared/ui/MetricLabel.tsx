import type { ReactNode } from 'react'
import { METRICAS, type MetricaKey } from '@/shared/domain/metricas'
import { InfoTip } from './InfoTip'

/** Etiqueta de un indicador con su explicación al lado. */
export function MetricLabel({ metrica, short = false, children }: { metrica: MetricaKey; short?: boolean; children?: ReactNode }) {
  const meta = METRICAS[metrica]
  return (
    <span className="inline-flex items-center gap-1">
      <span>{children ?? (short ? meta.short : meta.label)}</span>
      <InfoTip label={`Qué es: ${meta.label}`}>{meta.help}</InfoTip>
    </span>
  )
}

/** Solo el ícono de ayuda de un indicador (para encabezados de tabla, junto al botón de orden). */
export function MetricInfo({ metrica }: { metrica: MetricaKey }) {
  const meta = METRICAS[metrica]
  return <InfoTip label={`Qué es: ${meta.label}`}>{meta.help}</InfoTip>
}
