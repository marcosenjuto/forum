import { EmptyState } from '@/shared/ui'
import type { BusquedaBancas } from '../busqueda'
import { BancasEncontradas } from './BancasEncontradas'
import { ComposicionBloques } from './ComposicionBloques'

/** "Bancas por bloque" con búsqueda: los diputados que coinciden (clic → su panel) y los bloques que coinciden. */
export function ResultadoBusquedaBancas({ busqueda, total, onElegir }: { busqueda: BusquedaBancas; total: number; onElegir: (personaId: string) => void }) {
  if (busqueda.diputados.length === 0 && busqueda.bloques.length === 0) {
    return <EmptyState compact title="Nada coincide con esa búsqueda" description="Probá con el apellido del diputado o el nombre del bloque." />
  }
  return (
    <div className="flex flex-col gap-4">
      {busqueda.diputados.length > 0 ? <BancasEncontradas diputados={busqueda.diputados} onElegir={onElegir} /> : null}
      {busqueda.bloques.length > 0 ? (
        <div className="flex flex-col gap-1">
          {busqueda.diputados.length > 0 ? <p className="text-2xs font-semibold tracking-wider text-ink-subtle uppercase">Bloques</p> : null}
          <ComposicionBloques bloques={busqueda.bloques} total={total} />
        </div>
      ) : null}
    </div>
  )
}
