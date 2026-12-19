import type { HemicicloBloque } from '@/shared/api/contracts'
import { fmtInt, fmtPct } from '@/shared/lib/format'
import { BlocChip } from '@/shared/ui'

/** Bancas por bloque, de mayor a menor, con su parte del total. */
export function ComposicionBloques({ bloques, total }: { bloques: readonly HemicicloBloque[]; total: number }) {
  return (
    <ul className="flex max-h-[26rem] flex-col gap-2 overflow-y-auto pr-1 text-sm">
      {bloques.map((b) => (
        <li key={b.bloque?.id ?? 'sin'} className="flex items-center justify-between gap-3">
          <BlocChip bloque={b.bloque} />
          <span className="flex shrink-0 items-baseline gap-2">
            <span className="num font-semibold text-ink">{fmtInt(b.bancas)}</span>
            {total > 0 ? <span className="num w-12 text-right text-xs text-ink-muted">{fmtPct(b.bancas / total, 1)}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  )
}
