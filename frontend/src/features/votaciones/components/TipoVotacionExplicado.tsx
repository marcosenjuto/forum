import type { DinamicaVotacion } from '@/shared/api/contracts'
import { CONFLICTO, TERCEROS, textoPosicion } from '@/shared/domain/dinamica'
import { plural } from '@/shared/lib/format'
import { blocName } from '@/shared/lib/names'
import { InfoTip } from '@/shared/ui'
import { TipoVotacionBadge } from './TipoVotacionBadge'

/** El tipo de votación con su regla y cómo votó cada parte en el ícono de ayuda (que también anda en pantallas táctiles). */
export function TipoVotacionExplicado({ dinamica }: { dinamica: DinamicaVotacion }) {
  const { gobierno, oposicion, terceros } = dinamica
  return (
    <span className="flex min-w-0 items-center gap-1">
      <TipoVotacionBadge dinamica={dinamica} />
      <InfoTip label="Por qué se clasifica así">
        <p>{CONFLICTO[dinamica.tipo].regla}</p>
        <ul className="mt-2 flex flex-col gap-1">
          {gobierno ? (
            <li>
              Gobierno ({blocName(gobierno.bloque.nombre)}): <span className="font-medium text-ink">{textoPosicion(dinamica.lineaGobierno)}</span>
            </li>
          ) : null}
          {oposicion ? (
            <li>
              Principal oposición ({blocName(oposicion.bloque.nombre)}): <span className="font-medium text-ink">{textoPosicion(oposicion.posicion)}</span>
            </li>
          ) : null}
          {terceros ? (
            <li>
              Los demás bloques: <span className="font-medium text-ink">{TERCEROS[terceros]}</span> ({plural(dinamica.tercerosConGobierno ?? 0, 'voto', 'votos')} con el gobierno y{' '}
              {dinamica.tercerosContraGobierno ?? 0} en contra)
            </li>
          ) : null}
        </ul>
      </InfoTip>
    </span>
  )
}
