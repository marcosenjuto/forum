import type { DinamicaResumen } from '@/shared/api/contracts'
import { CONFLICTO, etiquetaConflicto } from '@/shared/domain/dinamica'
import { Badge } from '@/shared/ui'

/** Qué clase de votación fue y, si gobierno y oposición se enfrentaron, quién ganó. Sin datos no ocupa lugar. */
export function TipoVotacionBadge({ dinamica }: { dinamica: DinamicaResumen | null | undefined }) {
  if (!dinamica || dinamica.tipo === 'SIN_DATOS') return null
  return (
    <Badge variant="outline" title={CONFLICTO[dinamica.tipo].regla}>
      {etiquetaConflicto(dinamica)}
    </Badge>
  )
}
