import { VotacionTitulo } from '@/features/votaciones/components/VotacionRow'
import { VotoDeBloqueResumen } from '@/features/votaciones/components/VotoDeBloqueResumen'
import type { BloqueRef, VotacionDePar } from '@/shared/api/contracts'
import { CoincidenciaBadge } from './CoincidenciaBadge'

/** Una votación vista desde dos bloques: título y resultado final, cómo votó cada uno y si coincidieron. Va dentro de un `@container`. */
export function VotacionDeParItem({ a, b, fila }: { a: BloqueRef; b: BloqueRef; fila: VotacionDePar }) {
  return (
    <div className="grid grid-cols-2 items-start gap-x-4 gap-y-2.5 @3xl:grid-cols-[minmax(0,1fr)_13rem_13rem] @3xl:gap-x-6">
      <div className="col-span-2 min-w-0 @3xl:col-span-1">
        <VotacionTitulo votacion={fila.votacion} showDate compact marca={<CoincidenciaBadge coinciden={fila.coinciden} />} />
      </div>
      <VotoDeBloqueResumen bloque={a} voto={fila.a} />
      <VotoDeBloqueResumen bloque={b} voto={fila.b} />
    </div>
  )
}
