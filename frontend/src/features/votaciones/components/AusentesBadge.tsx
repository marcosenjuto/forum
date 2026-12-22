import type { DinamicaResumen } from '@/shared/api/contracts'
import { ausentesAlcanzaban } from '@/shared/domain/dinamica'
import { Badge } from '@/shared/ui'

/** Marca de lista: había ausentes de sobra para cambiar el resultado. No dice por qué faltaron. */
export function AusentesBadge({ dinamica }: { dinamica: DinamicaResumen | null | undefined }) {
  if (!dinamica || !ausentesAlcanzaban(dinamica)) return null
  return (
    <Badge tone="warn" variant="outline" title="Si todos los ausentes votaban del lado que perdió, el resultado era otro. El acta no dice por qué faltaron.">
      Los ausentes alcanzaban
    </Badge>
  )
}
