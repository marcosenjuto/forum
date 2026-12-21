import { fmtPct } from '@/shared/lib/format'

/** Cuán unido votó un bloque en una votación (índice de Rice), como cifra al costado de la fila. */
export function CohesionEnVotacion({ rice }: { rice: number | null }) {
  return (
    <span className="flex w-16 shrink-0 flex-col items-end" title={rice === null ? 'Sin índice: nadie del bloque votó a favor ni en contra' : undefined}>
      <span className="num text-lg leading-tight font-semibold text-ink">{fmtPct(rice, 1)}</span>
      <span className="text-xs text-ink-muted">cohesión</span>
    </span>
  )
}
