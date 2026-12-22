import type { BloqueApoyoAnual } from '@/shared/api/contracts'
import { StackedShareBar } from '@/shared/charts'
import { proporcionApoyo, segmentosApoyo } from '@/shared/domain/dinamica'
import { cn } from '@/shared/lib/cn'
import { fmtPct, plural } from '@/shared/lib/format'
import { ConteosApoyo } from './ConteosApoyo'

/** Un año del bloque frente a un gobierno: barra fina y % con el gobierno o, con pocas votaciones, solo los números. */
export function ApoyoAnioRow({ fila, actual }: { fila: BloqueApoyoAnual; actual: boolean }) {
  const con = proporcionApoyo(fila, 'con')
  return (
    <li
      aria-current={actual ? 'true' : undefined}
      className={cn(
        '-mx-2 grid min-h-6 grid-cols-[2rem_minmax(0,1fr)_6rem] items-center gap-x-2 rounded-sm px-2 text-xs',
        actual ? 'bg-surface-2 font-semibold text-ink' : 'text-ink-muted',
      )}
    >
      <span className="num">{fila.anio}</span>
      {con === null ? (
        <ConteosApoyo conteo={fila} />
      ) : (
        <span className="flex min-w-0 items-center gap-2">
          <StackedShareBar size="sm" showLegend={false} className="flex-1" ariaLabel={`Reparto de ${fila.anio}`} segments={segmentosApoyo(fila)} />
          <span className="num w-10 shrink-0 text-right">
            {fmtPct(con)}
            <span className="sr-only"> con el gobierno</span>
          </span>
        </span>
      )}
      <span className="num text-right whitespace-nowrap">{plural(fila.votaciones, 'votación', 'votaciones')}</span>
    </li>
  )
}
