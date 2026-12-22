import type { VotacionDetalle } from '@/shared/api/contracts'
import { votosDecisivos } from '@/shared/domain/dinamica'
import { fmtInt, plural } from '@/shared/lib/format'
import { BlocChip, InfoTip } from '@/shared/ui'

/**
 * Cuántos votos daban vuelta el resultado y qué bloques los tenían del lado que ganó. No aparece si fue consenso
 * ni si no se conoce la mayoría requerida (casi todas las actas anteriores a 2011).
 */
export function BloquesDecisivos({ votacion }: { votacion: VotacionDetalle }) {
  const decisivos = votosDecisivos(votacion)
  if (!decisivos) return null
  const { votos, ganador, perdedor, bloques, ausentes } = decisivos
  return (
    <section aria-label="Votos que cambiaban el resultado" className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line pt-2.5 text-sm text-ink-muted">
      <p className="flex items-center gap-1.5">
        <span>
          Alcanzaba con que {votos === 1 ? 'cambiara' : 'cambiaran'} <strong className="num text-base font-semibold text-ink">{plural(votos, 'voto', 'votos')}</strong>
        </span>
        <InfoTip label="Cómo se calcula">
          Votos {ganador} que, pasando al otro lado, daban otro resultado. Un bloque aparece si tenía al menos esa cantidad. Es una cuenta sobre el acta: supone que todo el bloque votaba al revés y
          que los demás no cambiaban. Los bloques grandes alcanzan casi siempre.
        </InfoTip>
      </p>
      {bloques.length > 0 ? (
        <ul aria-label={`Bloques que tenían esos votos ${ganador}`} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {bloques.map((b) => (
            <li key={b.bloque.id} className="flex min-w-0 items-center gap-1" title={`${plural(b.votos, 'voto', 'votos')} ${ganador}`}>
              <BlocChip bloque={b.bloque} short />
              <span className="num font-medium text-ink">{fmtInt(b.votos)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p>Ningún bloque los tenía por sí solo.</p>
      )}
      {ausentes !== null ? (
        <p className="font-medium text-warn">{ausentes === 1 ? `También cambiaba si el único ausente votaba ${perdedor}.` : `También cambiaba si los ${fmtInt(ausentes)} ausentes votaban ${perdedor}.`}</p>
      ) : null}
    </section>
  )
}
