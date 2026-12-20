import type { BloqueRef, VotoDeBloque } from '@/shared/api/contracts'
import { StackedShareBar } from '@/shared/charts'
import { conteoSegments, conteoTextos } from '@/shared/domain/votes'
import { blocName } from '@/shared/lib/names'
import { BlocChip, VoteBadge } from '@/shared/ui'

/** Cómo votó un bloque en una votación: su posición mayoritaria, la barra de reparto y los votos de sus integrantes (sin los ceros). */
export function VotoDeBloqueResumen({ bloque, voto }: { bloque: BloqueRef; voto: VotoDeBloque }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="flex items-center justify-between gap-2">
        <BlocChip bloque={bloque} short link={false} size="sm" />
        <VoteBadge voto={voto.posicion} short className="shrink-0" />
      </span>
      <StackedShareBar size="sm" showLegend={false} ariaLabel={`Cómo votó ${blocName(bloque.nombre)}`} segments={conteoSegments(voto)} />
      <span className="num text-xs text-ink-muted">{conteoTextos(voto).join(' · ')}</span>
    </div>
  )
}
