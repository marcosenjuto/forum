import type { ParSimilitud } from '@/shared/api/contracts'
import { fmtInt, fmtPct } from '@/shared/lib/format'

/** Detalle de la celda elegida en una matriz de coincidencia: cuántas veces coincidieron los dos, sobre cuántas comparables. */
export function ParCoincidencia({ a, b, par }: { a: string | undefined; b: string | undefined; par: ParSimilitud | undefined }) {
  return (
    <p className="rounded-md border border-line bg-surface-2 px-4 py-3 text-sm text-ink" role="status">
      <strong>{a}</strong> y <strong>{b}</strong>:{' '}
      {par ? (
        <>
          coincidieron en <span className="num font-semibold">{fmtInt(par.coincidencias)}</span> de <span className="num font-semibold">{fmtInt(par.comparables)}</span> votaciones comparables (
          {fmtPct(par.indice, 1)}).
        </>
      ) : (
        'no alcanzan el mínimo de votaciones comparables.'
      )}
    </p>
  )
}
