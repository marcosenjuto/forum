import { useId } from 'react'
import type { BloqueApoyoAnual } from '@/shared/api/contracts'
import { ApoyoAnioRow } from './ApoyoAnioRow'

/** Los años de un gobierno, uno por renglón, con el elegido en la página resaltado. */
export function ApoyoPorAnio({ anios, anio }: { anios: readonly BloqueApoyoAnual[]; anio: number }) {
  const titulo = useId()
  return (
    <div className="min-w-0">
      <p id={titulo} className="mb-1 text-xs text-ink-subtle">
        Con el gobierno, por año
      </p>
      <ul aria-labelledby={titulo} className="flex flex-col gap-0.5">
        {anios.map((fila) => (
          <ApoyoAnioRow key={fila.anio} fila={fila} actual={fila.anio === anio} />
        ))}
      </ul>
    </div>
  )
}
