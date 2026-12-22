import { APOYO, PARTES_APOYO, type ConteoApoyo } from '@/shared/domain/dinamica'
import { SwatchLabel } from '@/shared/charts'
import { fmtInt } from '@/shared/lib/format'

/** Las cuatro partes en números, en el orden y con los colores de la barra: para un año con pocas votaciones. */
export function ConteosApoyo({ conteo }: { conteo: ConteoApoyo }) {
  return (
    <ul className="num flex min-w-0 flex-wrap items-center gap-x-3">
      {PARTES_APOYO.map((parte) => (
        <li key={parte} title={`${APOYO[parte].label}: ${fmtInt(conteo[parte])}`}>
          <SwatchLabel color={APOYO[parte].color}>
            <span>
              <span className="sr-only">{APOYO[parte].label}: </span>
              {fmtInt(conteo[parte])}
            </span>
          </SwatchLabel>
        </li>
      ))}
    </ul>
  )
}
