import type { Banca } from '@/shared/api/contracts'
import { fmtInt } from '@/shared/lib/format'
import { PersonaCell } from '@/shared/ui'

const MAX_VISIBLES = 6

/** Diputados que coinciden con la búsqueda de la sección Bloques: un clic abre su panel, igual que la banca en el hemiciclo. */
export function BancasEncontradas({ diputados, onElegir }: { diputados: readonly Banca[]; onElegir: (personaId: string) => void }) {
  const resto = diputados.length - MAX_VISIBLES
  return (
    <div className="flex flex-col gap-1">
      <p className="text-2xs font-semibold tracking-wider text-ink-subtle uppercase">Diputados</p>
      <ul className="flex flex-col">
        {diputados.slice(0, MAX_VISIBLES).map((b) => (
          <li key={b.persona.id}>
            <button
              type="button"
              onClick={() => onElegir(b.persona.id)}
              className="-mx-2 flex w-[calc(100%+1rem)] rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2"
            >
              <PersonaCell persona={b.persona} bloque={b.bloque} distrito={b.distrito} link={false} />
            </button>
          </li>
        ))}
      </ul>
      {resto > 0 ? <p className="text-xs text-ink-muted">y {fmtInt(resto)} más: afiná la búsqueda.</p> : null}
    </div>
  )
}
